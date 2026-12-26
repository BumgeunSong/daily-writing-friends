-- 뉴스레터 수신 이메일 변경(이중 동의).
--
-- 새 주소로 바꾸려면 새 주소로 간 확인 메일의 링크를 눌러야 한다. 확인 전에는 users.email 이 그대로라서
-- 이전 주소로 계속 받는다. 확인하면 users.email 이 새 주소가 되고, 구독이 꺼져 있었다면 한 번에 켠다.
--
-- 쓰기는 모두 service_role 전용 함수 세 개를 거친다. 호출자 인증(로그인, 서명 토큰)은 Edge Function 이 맡는다.
--   newsletter_email_change_request  대기 중인 변경을 만들거나 같은 주소로 다시 보낼 자리를 연다
--   newsletter_email_change_confirm   링크 확인. 주소를 바꾸고 구독을 켠다
--   newsletter_email_change_cancel   대기 중인 변경을 지운다

SET lock_timeout = '5s';

-- 사용자당 대기 중인 변경은 하나다. id 는 확인 링크에 묶여서, 주소를 바꿔 다시 요청하면 이전 링크는 쓸 수 없게 된다.
CREATE TABLE public.newsletter_email_changes (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  new_email TEXT NOT NULL CHECK (new_email = btrim(new_email) AND new_email !~ '[\r\n]'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 확인 메일 발송 기록. 다시 보내기 간격과 하루 상한을 센다. 남의 주소로 확인 메일을 퍼뜨리는 남용을 막는다.
CREATE TABLE public.newsletter_email_change_sends (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX newsletter_email_change_sends_user_idx
  ON public.newsletter_email_change_sends (user_id, created_at);
-- 한 수신자 주소가 여러 계정에서 받는 확인 메일을 세는 제한이 쓴다.
CREATE INDEX newsletter_email_change_sends_address_idx
  ON public.newsletter_email_change_sends (lower(email), created_at);

ALTER TABLE public.newsletter_email_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_email_change_sends ENABLE ROW LEVEL SECURITY;

-- 본인의 대기 중인 변경만 읽는다(설정 화면의 확인 대기 표시). 쓰기 정책은 없다.
CREATE POLICY newsletter_email_changes_select_own
  ON public.newsletter_email_changes
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON public.newsletter_email_changes FROM anon, authenticated;
REVOKE ALL ON public.newsletter_email_change_sends FROM anon, authenticated;
GRANT SELECT ON public.newsletter_email_changes TO authenticated;
GRANT ALL ON public.newsletter_email_changes TO service_role;
GRANT ALL ON public.newsletter_email_change_sends TO service_role;

SELECT public.deny_oauth_client_writes('public.newsletter_email_changes');
SELECT public.deny_oauth_client_writes('public.newsletter_email_change_sends');

-- 확인 메일을 보내도 되는지 정하고, 보내도 되면 발송 기록과 대기 중인 변경을 남긴다.
-- p_email 이 NULL 이면 대기 중인 변경을 같은 주소로 다시 보낸다.
-- outcome: sent | throttled | unchanged | invalid_email | no_pending
CREATE OR REPLACE FUNCTION public.newsletter_email_change_request(p_user_id uuid, p_email text)
RETURNS TABLE (outcome text, request_id uuid, new_email text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := btrim(p_email);
  v_current text;
  v_pending public.newsletter_email_changes%ROWTYPE;
BEGIN
  -- 같은 사용자의 동시 요청이 간격 검사를 함께 통과하지 못하게 직렬화한다.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  SELECT * INTO v_pending FROM public.newsletter_email_changes c WHERE c.user_id = p_user_id;

  IF p_email IS NULL THEN
    IF v_pending.user_id IS NULL THEN
      RETURN QUERY SELECT 'no_pending'::text, NULL::uuid, NULL::text;
      RETURN;
    END IF;
    v_email := v_pending.new_email;
  END IF;

  -- 메일 라이브러리가 수신자 문자열을 이름과 주소로, 또는 쉼표로 여러 수신자로 쪼갤 수 있는 문자를 막는다.
  IF length(v_email) > 254 OR v_email !~ '^[^@\s<>,;:"''()\[\]\\]+@[^@\s<>,;:"''()\[\]\\]+\.[^@\s<>,;:"''()\[\]\\]+$' THEN
    RETURN QUERY SELECT 'invalid_email'::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  SELECT btrim(coalesce(u.email, '')) INTO v_current FROM public.users u WHERE u.id = p_user_id;
  IF lower(v_current) = lower(v_email) THEN
    RETURN QUERY SELECT 'unchanged'::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF EXISTS (
       SELECT 1 FROM public.newsletter_email_change_sends s
       WHERE s.user_id = p_user_id AND s.created_at > now() - interval '60 seconds'
     )
     OR (
       SELECT count(*) FROM public.newsletter_email_change_sends s
       WHERE s.user_id = p_user_id AND s.created_at > now() - interval '24 hours'
     ) >= 10
     -- 계정을 여러 개 만들어 한 사람의 주소로 확인 메일을 퍼붓는 일을 주소 단위로 막는다.
     OR (
       SELECT count(*) FROM public.newsletter_email_change_sends s
       WHERE lower(s.email) = lower(v_email) AND s.created_at > now() - interval '1 hour'
     ) >= 3
     OR (
       SELECT count(*) FROM public.newsletter_email_change_sends s
       WHERE lower(s.email) = lower(v_email) AND s.created_at > now() - interval '24 hours'
     ) >= 5
  THEN
    RETURN QUERY SELECT 'throttled'::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  -- 다른 주소로 바꿔 다시 요청하면 새 id 가 되어 이전 확인 링크가 죽는다. 같은 주소면 id 를 지켜 이전 링크도 산다.
  IF v_pending.user_id IS NULL OR lower(v_pending.new_email) <> lower(v_email) THEN
    INSERT INTO public.newsletter_email_changes AS c (user_id, id, new_email)
    VALUES (p_user_id, gen_random_uuid(), v_email)
    ON CONFLICT (user_id) DO UPDATE
      SET id = gen_random_uuid(), new_email = EXCLUDED.new_email, created_at = now()
    RETURNING c.* INTO v_pending;
  END IF;

  INSERT INTO public.newsletter_email_change_sends (user_id, email) VALUES (p_user_id, v_email);

  RETURN QUERY SELECT 'sent'::text, v_pending.id, v_pending.new_email;
END;
$$;

-- 확인 링크. 링크의 요청 id 가 지금 대기 중인 변경과 같을 때만 주소를 바꾼다.
-- 구독 상태가 무엇이든 확인한 주소로 구독을 켠다(주소 확인이 곧 구독 동의다).
-- 차단은 이전 주소의 상태라서 새 주소로 바꾸면 풀린다.
-- 결과: confirmed | stale
CREATE OR REPLACE FUNCTION public.newsletter_email_change_confirm(p_user_id uuid, p_request_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pending public.newsletter_email_changes%ROWTYPE;
  v_previous_status text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  SELECT * INTO v_pending FROM public.newsletter_email_changes c
  WHERE c.user_id = p_user_id AND c.id = p_request_id;
  IF v_pending.user_id IS NULL THEN
    RETURN 'stale';
  END IF;

  SELECT s.status INTO v_previous_status FROM public.newsletter_subscriptions s WHERE s.user_id = p_user_id;

  UPDATE public.users SET email = v_pending.new_email WHERE id = p_user_id;

  INSERT INTO public.newsletter_subscriptions AS s (user_id, email, status, consented_at, consent_source)
  VALUES (p_user_id, v_pending.new_email, 'subscribed', now(), 'mail_link')
  ON CONFLICT (user_id) DO UPDATE
    SET email = EXCLUDED.email,
        status = 'subscribed',
        consented_at = CASE WHEN s.status = 'subscribed' THEN s.consented_at ELSE now() END,
        consent_source = CASE WHEN s.status = 'subscribed' THEN s.consent_source ELSE 'mail_link' END,
        unsubscribed_at = NULL,
        unsubscribe_source = NULL,
        blocked_at = NULL,
        blocked_reason = NULL,
        updated_at = now();

  IF v_previous_status IS DISTINCT FROM 'subscribed' THEN
    INSERT INTO public.newsletter_subscription_events (user_id, email, action, source)
    VALUES (p_user_id, v_pending.new_email, 'subscribe', 'mail_link');
  END IF;

  DELETE FROM public.newsletter_email_changes WHERE user_id = p_user_id;
  RETURN 'confirmed';
END;
$$;

CREATE OR REPLACE FUNCTION public.newsletter_email_change_cancel(p_user_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.newsletter_email_changes WHERE user_id = p_user_id;
$$;

REVOKE ALL ON FUNCTION public.newsletter_email_change_request(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newsletter_email_change_confirm(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newsletter_email_change_cancel(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newsletter_email_change_request(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.newsletter_email_change_confirm(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.newsletter_email_change_cancel(uuid) TO service_role;

RESET lock_timeout;
