-- 뉴스레터 발송: 캠페인, 발송 대기열(= 멱등 발송 기록), 웹훅 기록, 대상 계산.
--
-- 모든 객체는 service_role 전용이다. 앱(anon, authenticated)은 읽지도 쓰지도 못한다.
-- 시간대 규칙(KST 21시~8시 발송 금지)은 newsletter_is_quiet_hours 한 곳에만 둔다.
-- MCP(요청 거부)와 발송 워커(백그라운드 일시 중지)가 모두 이 함수를 거친다.
--
-- 롤백: supabase/rollbacks/20261223000100_add_newsletter_sending.down.sql

SET lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 차단(반송, 스팸 신고)을 기록할 수 있게 기존 제약을 넓힌다.
-- ---------------------------------------------------------------------------
ALTER TABLE public.newsletter_subscriptions
  ADD COLUMN blocked_at TIMESTAMPTZ,
  ADD COLUMN blocked_reason TEXT;

ALTER TABLE public.newsletter_subscription_events
  DROP CONSTRAINT newsletter_subscription_events_action_check,
  DROP CONSTRAINT newsletter_subscription_events_source_check;
ALTER TABLE public.newsletter_subscription_events
  ADD CONSTRAINT newsletter_subscription_events_action_check
    CHECK (action IN ('subscribe', 'unsubscribe', 'block')),
  ADD CONSTRAINT newsletter_subscription_events_source_check
    CHECK (source IN ('settings', 'signup_form', 'mail_link', 'mail_app', 'webhook'));

-- ---------------------------------------------------------------------------
-- 캠페인과 발송 대기열
-- ---------------------------------------------------------------------------
CREATE TABLE public.newsletter_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- 같은 발송을 두 번 호출해도 한 캠페인이 되게 하는 키. 호출자가 주거나 내용 해시를 쓴다.
  campaign_key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('newsletter', 'consent_request', 'test')),
  subject TEXT NOT NULL CHECK (subject <> '' AND subject !~ '[\r\n]'),
  -- 공통 틀까지 입힌 HTML. 사용자별 링크 자리는 {{unsubscribe_url}}, {{consent_url}}.
  html TEXT NOT NULL,
  text_body TEXT NOT NULL,
  -- 호출한 admin 의 이메일. 누가 보냈는지 추적한다.
  created_by TEXT NOT NULL,
  -- 취소하면 시각이 찍힌다. 취소된 캠페인에는 사람을 더하지 않는다.
  canceled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.newsletter_deliveries (
  campaign_id UUID NOT NULL REFERENCES public.newsletter_campaigns(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  -- 최근 활동한 사람부터 보내려고 대기열에 넣을 때의 마지막 활동 시각을 적어 둔다.
  priority TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped', 'canceled')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  claimed_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- (캠페인, 사용자) 한 쌍은 한 번만 존재한다. 이 키가 중복 발송을 막는다.
  PRIMARY KEY (campaign_id, user_id)
);
CREATE INDEX newsletter_deliveries_queue_idx
  ON public.newsletter_deliveries (next_attempt_at, priority DESC NULLS LAST)
  WHERE status IN ('pending', 'sending');
CREATE INDEX newsletter_deliveries_user_idx ON public.newsletter_deliveries (user_id);
-- 주소 단위 검사(수신 거부, 차단)가 구독 행을 순차 검색하지 않게 한다.
CREATE INDEX newsletter_subscriptions_address_idx
  ON public.newsletter_subscriptions (lower(btrim(email)));

-- Resend 웹훅은 같은 이벤트를 다시 보낼 수 있다. svix-id 로 한 번만 처리한다.
CREATE TABLE public.newsletter_webhook_events (
  svix_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  blocked_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.newsletter_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_webhook_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.newsletter_campaigns FROM anon, authenticated;
REVOKE ALL ON public.newsletter_deliveries FROM anon, authenticated;
REVOKE ALL ON public.newsletter_webhook_events FROM anon, authenticated;
GRANT ALL ON public.newsletter_campaigns TO service_role;
GRANT ALL ON public.newsletter_deliveries TO service_role;
GRANT ALL ON public.newsletter_webhook_events TO service_role;

SELECT public.deny_oauth_client_writes('public.newsletter_campaigns');
SELECT public.deny_oauth_client_writes('public.newsletter_deliveries');
SELECT public.deny_oauth_client_writes('public.newsletter_webhook_events');

-- ---------------------------------------------------------------------------
-- 야간 발송 금지: 한국 시간 21시부터 8시 전까지.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.newsletter_is_quiet_hours(p_at timestamptz DEFAULT now())
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT extract(hour FROM p_at AT TIME ZONE 'Asia/Seoul') >= 21
      OR extract(hour FROM p_at AT TIME ZONE 'Asia/Seoul') < 8;
$$;

-- 같은 주소로 수신 거부하거나 차단(반송, 스팸 신고)된 회원 계정이 하나라도 있는가.
-- users.email 에는 UNIQUE 가 없어서 한 주소를 여러 계정이 쓸 수 있다. 거부와 차단은 계정이 아니라 주소(편지함)를 따른다.
CREATE OR REPLACE FUNCTION public.newsletter_address_suppressed(p_email text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.newsletter_subscriptions b
    WHERE b.status IN ('unsubscribed', 'blocked') AND lower(btrim(b.email)) = lower(btrim(p_email))
  );
$$;

-- 재동의 요청 상기 메일은 앞 요청이 나간 뒤 최소 이 간격을 둔다.
CREATE OR REPLACE FUNCTION public.newsletter_consent_reminder_interval()
RETURNS interval
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$ SELECT interval '7 days' $$;

-- ---------------------------------------------------------------------------
-- 대상 계산.
--   newsletter      동의 완료(subscribed)한 회원. 동의한 그 주소(구독 행 email)와 지금 users.email 이 같아야 한다.
--   consent_request 미응답(구독 행 없음) 회원. 한 사람에게 최대 두 번(첫 요청 + 상기 한 번).
--                   같은 종류의 대기 중 건이 있으면 빠지고, 상기는 앞 요청이 나간 뒤 7일 뒤부터다.
-- 공통 조건: 한 번이라도 게시판 권한이 있었고, 이메일이 있다.
-- 주소 단위: 같은 주소의 다른 계정이 수신 거부하거나 차단됐으면 빠진다. 같은 주소는 한 건으로 합친다(최근 활동한 계정).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.newsletter_audience(p_kind text)
RETURNS TABLE (user_id uuid, email text, last_active_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT DISTINCT ON (lower(btrim(c.email))) c.user_id, c.email, c.last_active_at
  FROM (
    SELECT u.id AS user_id,
           btrim(u.email) AS email,
           greatest(
             (SELECT max(p.created_at) FROM public.posts p WHERE p.author_id = u.id),
             (SELECT max(cm.created_at) FROM public.comments cm WHERE cm.user_id = u.id)
           ) AS last_active_at
    FROM public.users u
    LEFT JOIN public.newsletter_subscriptions s ON s.user_id = u.id
    WHERE btrim(coalesce(u.email, '')) <> ''
      AND EXISTS (SELECT 1 FROM public.user_board_permissions ubp WHERE ubp.user_id = u.id)
      AND NOT public.newsletter_address_suppressed(u.email)
      AND CASE p_kind
        WHEN 'newsletter' THEN
          s.status = 'subscribed' AND lower(btrim(s.email)) = lower(btrim(u.email))
        WHEN 'consent_request' THEN
          s.user_id IS NULL
          -- 같은 주소의 다른 계정이 이미 동의했으면 같은 편지함에 다시 묻지 않는다.
          AND NOT EXISTS (
            SELECT 1 FROM public.newsletter_subscriptions o
            WHERE lower(btrim(o.email)) = lower(btrim(u.email))
          )
          -- 대기, 횟수, 간격은 계정이 아니라 주소(deliveries.email) 기준이다. 영구 실패(failed)도 한 번 보낸 것으로 센다.
          AND NOT EXISTS (
            SELECT 1 FROM public.newsletter_deliveries d
            JOIN public.newsletter_campaigns k ON k.id = d.campaign_id
            WHERE lower(btrim(d.email)) = lower(btrim(u.email)) AND k.kind = 'consent_request' AND d.status IN ('pending', 'sending')
          )
          AND (
            SELECT count(*) FROM public.newsletter_deliveries d
            JOIN public.newsletter_campaigns k ON k.id = d.campaign_id
            WHERE lower(btrim(d.email)) = lower(btrim(u.email)) AND k.kind = 'consent_request' AND d.status IN ('pending', 'sending', 'sent', 'failed')
          ) < 2
          AND NOT EXISTS (
            SELECT 1 FROM public.newsletter_deliveries d
            JOIN public.newsletter_campaigns k ON k.id = d.campaign_id
            WHERE lower(btrim(d.email)) = lower(btrim(u.email)) AND k.kind = 'consent_request' AND d.status IN ('sent', 'failed')
              AND coalesce(d.sent_at, d.claimed_at, d.created_at) > now() - public.newsletter_consent_reminder_interval()
          )
        ELSE false
      END
  ) c
  ORDER BY lower(btrim(c.email)), c.last_active_at DESC NULLS LAST, c.user_id;
$$;

-- ---------------------------------------------------------------------------
-- 대기열에 넣기. 같은 campaign_key 로 다시 부르면 새로 들어갈 사람만 더한다(멱등).
-- p_limit 은 필수이고, 이 캠페인 대기열의 총 인원 상한이다(이번에 더할 인원이 아니다). 같은 호출을 다시 해도 늘지 않는다.
-- 최근 활동한 사람부터 채우고, 나중에 같은 키로 더 큰 p_limit 을 주면 모자란 만큼만 더한다.
-- 같은 키인데 종류, 제목, 본문이 다르면 거부한다. 취소된 캠페인에는 더하지 않는다.
-- 뉴스레터는 같은 제목, 본문의 다른 캠페인에서 이미 sent 인 주소를 뺀다(취소 뒤 새 키로 이어 보내기).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.newsletter_enqueue(
  p_campaign_key text,
  p_kind text,
  p_subject text,
  p_html text,
  p_text text,
  p_created_by text,
  p_limit integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_campaign public.newsletter_campaigns%ROWTYPE;
  v_created boolean := false;
  v_queued integer;
  v_total integer;
  v_existing integer;
  v_room integer;
BEGIN
  IF p_kind NOT IN ('newsletter', 'consent_request') THEN
    RAISE EXCEPTION 'invalid kind: %', p_kind USING ERRCODE = '22023';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 THEN
    RAISE EXCEPTION 'invalid limit: %', p_limit USING ERRCODE = '22023';
  END IF;
  IF public.newsletter_is_quiet_hours() THEN
    RAISE EXCEPTION 'newsletter_quiet_hours' USING ERRCODE = 'P0001';
  END IF;

  -- 같은 키의 동시 호출을 줄 세운다.
  PERFORM pg_advisory_xact_lock(hashtextextended('newsletter_enqueue:' || p_campaign_key, 0));

  SELECT * INTO v_campaign FROM public.newsletter_campaigns WHERE campaign_key = p_campaign_key;
  IF FOUND THEN
    IF v_campaign.kind <> p_kind OR v_campaign.subject <> p_subject OR v_campaign.html <> p_html THEN
      RAISE EXCEPTION 'newsletter_campaign_key_conflict' USING ERRCODE = 'P0001';
    END IF;
    IF v_campaign.canceled_at IS NOT NULL THEN
      RAISE EXCEPTION 'newsletter_campaign_canceled' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    INSERT INTO public.newsletter_campaigns (campaign_key, kind, subject, html, text_body, created_by)
    VALUES (p_campaign_key, p_kind, p_subject, p_html, p_text, p_created_by)
    RETURNING * INTO v_campaign;
    v_created := true;
  END IF;

  SELECT count(*) INTO v_existing FROM public.newsletter_deliveries WHERE campaign_id = v_campaign.id;
  v_room := greatest(p_limit - v_existing, 0);

  WITH picked AS (
    SELECT a.user_id, a.email, a.last_active_at
    FROM public.newsletter_audience(p_kind) a
    WHERE NOT EXISTS (
      SELECT 1 FROM public.newsletter_deliveries d
      WHERE d.campaign_id = v_campaign.id
        AND (d.user_id = a.user_id OR lower(btrim(d.email)) = lower(btrim(a.email)))
    )
      -- 취소 뒤 새 키로 같은 제목, 본문을 다시 부르면 이미 받은 주소는 뺀다(뉴스레터만. 재동의 상기는 같은 본문이어도 된다).
      AND (
        p_kind <> 'newsletter'
        OR NOT EXISTS (
          SELECT 1 FROM public.newsletter_deliveries d
          JOIN public.newsletter_campaigns k ON k.id = d.campaign_id
          WHERE d.status = 'sent' AND k.kind = p_kind AND k.subject = p_subject AND k.html = p_html
            AND lower(btrim(d.email)) = lower(btrim(a.email))
        )
      )
    ORDER BY a.last_active_at DESC NULLS LAST, a.user_id
    LIMIT v_room
  ), ins AS (
    INSERT INTO public.newsletter_deliveries (campaign_id, user_id, email, priority)
    SELECT v_campaign.id, picked.user_id, picked.email, picked.last_active_at FROM picked
    ON CONFLICT (campaign_id, user_id) DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO v_queued FROM ins;

  SELECT count(*) INTO v_total FROM public.newsletter_deliveries WHERE campaign_id = v_campaign.id;

  RETURN jsonb_build_object(
    'campaign_id', v_campaign.id,
    'created', v_created,
    'queued', v_queued,
    'total_in_campaign', v_total
  );
END;
$$;

-- 캠페인 취소(킬 스위치). 아직 보내지 않은 건(pending)만 canceled 로 바꾼다. 이미 보낸 건과 전송 중인 건은 그대로다.
-- 야간에도 된다. campaign_key 나 campaign id 문자열 중 하나로 찾는다.
CREATE OR REPLACE FUNCTION public.newsletter_cancel(p_campaign text, p_apply boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_campaign public.newsletter_campaigns%ROWTYPE;
  v_pending integer;
BEGIN
  SELECT * INTO v_campaign FROM public.newsletter_campaigns
  WHERE campaign_key = p_campaign OR id::text = p_campaign
  ORDER BY (campaign_key = p_campaign) DESC
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'newsletter_campaign_not_found' USING ERRCODE = 'P0001';
  END IF;
  IF v_campaign.kind = 'test' THEN
    RAISE EXCEPTION 'newsletter_campaign_not_found' USING ERRCODE = 'P0001';
  END IF;

  SELECT count(*) INTO v_pending FROM public.newsletter_deliveries WHERE campaign_id = v_campaign.id AND status = 'pending';
  IF p_apply THEN
    UPDATE public.newsletter_campaigns SET canceled_at = coalesce(canceled_at, now()) WHERE id = v_campaign.id;
    UPDATE public.newsletter_deliveries
    SET status = 'canceled', error = 'canceled by admin'
    WHERE campaign_id = v_campaign.id AND status = 'pending';
  END IF;

  RETURN jsonb_build_object(
    'campaign_id', v_campaign.id,
    'campaign_key', v_campaign.campaign_key,
    'subject', v_campaign.subject,
    'pending', v_pending,
    'sending', (SELECT count(*) FROM public.newsletter_deliveries WHERE campaign_id = v_campaign.id AND status = 'sending'),
    'sent', (SELECT count(*) FROM public.newsletter_deliveries WHERE campaign_id = v_campaign.id AND status = 'sent'),
    'applied', p_apply
  );
END;
$$;

-- 나에게 테스트 발송. 매번 새 캠페인이고 야간에도 된다. 받는 사람은 이메일이 같은 회원 한 명이다.
CREATE OR REPLACE FUNCTION public.newsletter_enqueue_test(
  p_admin_email text,
  p_subject text,
  p_html text,
  p_text text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user public.users%ROWTYPE;
  v_campaign_id uuid;
BEGIN
  SELECT * INTO v_user FROM public.users u
  WHERE lower(btrim(u.email)) = lower(btrim(p_admin_email))
  ORDER BY u.created_at
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'newsletter_admin_user_not_found' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.newsletter_campaigns (campaign_key, kind, subject, html, text_body, created_by)
  VALUES ('test-' || gen_random_uuid()::text, 'test', p_subject, p_html, p_text, p_admin_email)
  RETURNING id INTO v_campaign_id;

  INSERT INTO public.newsletter_deliveries (campaign_id, user_id, email, priority)
  VALUES (v_campaign_id, v_user.id, btrim(v_user.email), now());

  RETURN v_campaign_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 워커가 묶음을 가져간다. 한 번에 p_limit 건.
--   1. 야간에는 테스트만 가져간다. 나머지는 대기열에 그대로 두고 8시 이후에 이어서 보낸다.
--   2. 후보(pending, 또는 10분 넘게 멈춘 sending)를 FOR UPDATE SKIP LOCKED 로 p_limit 건만 잡는다.
--      워커가 겹쳐 돌아도 같은 건을 두 번 가져가지 않는다.
--   3. 잡은 후보에만 보내기 직전 재검사를 한다(pending 이든 멈춘 sending 이든 같다). 더 이상 대상이 아니면
--      보내지 않고 skipped 로 닫는다: 수신 거부, 차단(주소 단위), 구독 행의 주소와 다른 주소, 재동의 요청 후 이미 응답.
--   4. 멈춘 sending 중 시도가 한도(3)를 넘은 건은 failed 로 닫는다.
-- 재검사가 후보 행에만 걸려서 대기열이 길어져도 한 번의 비용은 p_limit 에 비례한다.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.newsletter_claim_batch(p_limit integer, p_campaign_id uuid DEFAULT NULL)
RETURNS TABLE (
  campaign_id uuid,
  user_id uuid,
  email text,
  kind text,
  subject text,
  html text,
  text_body text,
  attempts integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_quiet boolean := public.newsletter_is_quiet_hours();
BEGIN
  IF p_limit < 1 OR p_limit > 500 THEN
    RAISE EXCEPTION 'invalid limit: %', p_limit USING ERRCODE = '22023';
  END IF;

  UPDATE public.newsletter_deliveries d
  SET status = 'failed', error = coalesce(d.error, 'stale claim after max attempts')
  WHERE d.status = 'sending' AND d.claimed_at < now() - interval '10 minutes' AND d.attempts >= 3;

  RETURN QUERY
  WITH picked AS (
    SELECT d.campaign_id, d.user_id, d.email, c.kind
    FROM public.newsletter_deliveries d
    JOIN public.newsletter_campaigns c ON c.id = d.campaign_id
    WHERE (
        (d.status = 'pending' AND d.next_attempt_at <= now())
        OR (d.status = 'sending' AND d.claimed_at < now() - interval '10 minutes' AND d.attempts < 3)
      )
      AND c.canceled_at IS NULL
      AND (p_campaign_id IS NULL OR d.campaign_id = p_campaign_id)
      AND (NOT v_quiet OR c.kind = 'test')
    ORDER BY (c.kind = 'test') DESC, d.priority DESC NULLS LAST, d.created_at, d.user_id
    LIMIT p_limit
    FOR UPDATE OF d SKIP LOCKED
  ), checked AS (
    SELECT pk.campaign_id, pk.user_id,
      (
        pk.kind = 'test'
        OR (
          NOT public.newsletter_address_suppressed(pk.email)
          AND CASE pk.kind
            WHEN 'newsletter' THEN EXISTS (
              SELECT 1 FROM public.newsletter_subscriptions s
              WHERE s.user_id = pk.user_id AND s.status = 'subscribed' AND lower(btrim(s.email)) = lower(btrim(pk.email))
            )
            WHEN 'consent_request' THEN NOT EXISTS (
              SELECT 1 FROM public.newsletter_subscriptions s
              WHERE s.user_id = pk.user_id OR lower(btrim(s.email)) = lower(btrim(pk.email))
            )
            ELSE false
          END
        )
      ) AS eligible
    FROM picked pk
  ), skipped AS (
    UPDATE public.newsletter_deliveries d
    SET status = 'skipped', error = 'no longer eligible'
    FROM checked ck
    WHERE d.campaign_id = ck.campaign_id AND d.user_id = ck.user_id AND NOT ck.eligible
    RETURNING 1
  ), claimed AS (
    UPDATE public.newsletter_deliveries d
    SET status = 'sending', attempts = d.attempts + 1, claimed_at = now()
    FROM checked ck
    WHERE d.campaign_id = ck.campaign_id AND d.user_id = ck.user_id AND ck.eligible
    RETURNING d.campaign_id, d.user_id, d.email, d.attempts
  )
  SELECT cl.campaign_id, cl.user_id, cl.email, c.kind, c.subject, c.html, c.text_body, cl.attempts
  FROM claimed cl
  JOIN public.newsletter_campaigns c ON c.id = cl.campaign_id;
END;
$$;

-- 발송 결과를 기록한다. 실패는 한도(3회)까지 5분, 10분 뒤에 다시 시도한다. 영구 오류는 바로 닫는다.
CREATE OR REPLACE FUNCTION public.newsletter_complete_delivery(
  p_campaign_id uuid,
  p_user_id uuid,
  p_ok boolean,
  p_error text DEFAULT NULL,
  p_permanent boolean DEFAULT false
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status text;
BEGIN
  UPDATE public.newsletter_deliveries d
  SET status = CASE
        WHEN p_ok THEN 'sent'
        WHEN p_permanent OR d.attempts >= 3 THEN 'failed'
        ELSE 'pending'
      END,
      sent_at = CASE WHEN p_ok THEN now() ELSE d.sent_at END,
      error = CASE WHEN p_ok THEN NULL ELSE left(coalesce(p_error, 'unknown error'), 500) END,
      next_attempt_at = CASE WHEN p_ok THEN d.next_attempt_at ELSE now() + (d.attempts * interval '5 minutes') END
  WHERE d.campaign_id = p_campaign_id AND d.user_id = p_user_id AND d.status = 'sending'
  RETURNING d.status INTO v_status;
  RETURN v_status;
END;
$$;

-- ---------------------------------------------------------------------------
-- 반송, 스팸 신고: 해당 주소를 가진 회원을 차단 상태로 바꾼다. 구독 행이 없으면(미응답) 행을 만든다.
-- svix-id 가 이미 처리된 이벤트면 아무것도 하지 않고 -1 을 돌려준다.
-- 차단 상태는 newsletter_apply 가 되살리지 않는다.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.newsletter_block_addresses(
  p_svix_id text,
  p_event_type text,
  p_emails text[],
  p_reason text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inserted integer;
  v_blocked integer := 0;
  v_user record;
BEGIN
  INSERT INTO public.newsletter_webhook_events (svix_id, event_type)
  VALUES (p_svix_id, p_event_type)
  ON CONFLICT (svix_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN
    RETURN -1;
  END IF;

  FOR v_user IN
    SELECT u.id AS user_id, btrim(u.email) AS email
    FROM public.users u
    WHERE lower(btrim(u.email)) = ANY (SELECT lower(btrim(e)) FROM unnest(p_emails) AS e)
    UNION
    SELECT s.user_id, btrim(s.email)
    FROM public.newsletter_subscriptions s
    WHERE lower(btrim(s.email)) = ANY (SELECT lower(btrim(e)) FROM unnest(p_emails) AS e)
  LOOP
    INSERT INTO public.newsletter_subscriptions AS s (user_id, email, status, blocked_at, blocked_reason)
    VALUES (v_user.user_id, v_user.email, 'blocked', now(), left(p_reason, 200))
    ON CONFLICT (user_id) DO UPDATE
      SET status = 'blocked', blocked_at = now(), blocked_reason = EXCLUDED.blocked_reason, updated_at = now()
      WHERE s.status <> 'blocked';
    IF FOUND THEN
      INSERT INTO public.newsletter_subscription_events (user_id, email, action, source)
      VALUES (v_user.user_id, v_user.email, 'block', 'webhook');
      v_blocked := v_blocked + 1;
    END IF;
  END LOOP;

  UPDATE public.newsletter_webhook_events SET blocked_count = v_blocked WHERE svix_id = p_svix_id;
  RETURN v_blocked;
END;
$$;

REVOKE ALL ON FUNCTION public.newsletter_is_quiet_hours(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newsletter_address_suppressed(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newsletter_consent_reminder_interval() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newsletter_cancel(text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newsletter_audience(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newsletter_enqueue(text, text, text, text, text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newsletter_enqueue_test(text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newsletter_claim_batch(integer, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newsletter_complete_delivery(uuid, uuid, boolean, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newsletter_block_addresses(text, text, text[], text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newsletter_is_quiet_hours(timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.newsletter_address_suppressed(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.newsletter_consent_reminder_interval() TO service_role;
GRANT EXECUTE ON FUNCTION public.newsletter_cancel(text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.newsletter_audience(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.newsletter_enqueue(text, text, text, text, text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.newsletter_enqueue_test(text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.newsletter_claim_batch(integer, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.newsletter_complete_delivery(uuid, uuid, boolean, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.newsletter_block_addresses(text, text, text[], text) TO service_role;

RESET lock_timeout;
