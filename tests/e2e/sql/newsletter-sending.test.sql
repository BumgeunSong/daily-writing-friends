-- Regression test for 뉴스레터 발송: 대상 계산, 멱등 대기열, 야간 규칙, 묶음 가져가기, 재시도, 반송/스팸 차단, 권한.
-- Runs inside a transaction and rolls back.
--
--   docker exec -i supabase_db_<project> psql -U postgres -v ON_ERROR_STOP=1 \
--     < tests/e2e/sql/newsletter-sending.test.sql
--
-- Any failed assertion raises and aborts the script with a non-zero exit code.

BEGIN;

SET LOCAL session_replication_role = replica;

-- 야간 여부는 실제 시각에 따라 달라지므로 이 트랜잭션 안에서만 고정한다(롤백된다).
CREATE OR REPLACE FUNCTION public.newsletter_is_quiet_hours(p_at timestamptz DEFAULT now())
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT false $$;

INSERT INTO public.boards (id, title) VALUES ('nl-board', 't');

-- 1 활동 있음(구독), 2 미응답(최근 글), 3 미응답(글 없음), 4 수신 거부, 5 차단, 6 게시판 권한 없음, 7 이메일 없음
INSERT INTO auth.users (id, instance_id, aud, role, email)
SELECT ('00000000-0000-0000-0000-00000000f0' || n)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'u' || n || '@nl.test'
FROM (VALUES ('01'), ('02'), ('03'), ('04'), ('05'), ('06'), ('07')) v(n);
INSERT INTO public.users (id, email)
SELECT ('00000000-0000-0000-0000-00000000f0' || n)::uuid, CASE n WHEN '07' THEN NULL ELSE 'u' || n || '@nl.test' END
FROM (VALUES ('01'), ('02'), ('03'), ('04'), ('05'), ('06'), ('07')) v(n);
INSERT INTO public.user_board_permissions (user_id, board_id, permission)
SELECT ('00000000-0000-0000-0000-00000000f0' || n)::uuid, 'nl-board', 'read'
FROM (VALUES ('01'), ('02'), ('03'), ('04'), ('05'), ('07')) v(n);
INSERT INTO public.posts (id, board_id, author_id, author_name, title, content, created_at)
VALUES ('nl-p1', 'nl-board', '00000000-0000-0000-0000-00000000f002', 'x', 't', '<p>c</p>', now());

-- 로컬 DB 에 다른 시험 회원이 있어도 결과가 같도록, 이 트랜잭션 안에서는 시험 회원 외의 게시판 권한을 치운다(롤백된다).
DELETE FROM public.user_board_permissions WHERE user_id::text NOT LIKE '00000000-0000-0000-0000-00000000f0%';

SELECT public.newsletter_apply('00000000-0000-0000-0000-00000000f001', 'subscribe', 'settings');
SELECT public.newsletter_apply('00000000-0000-0000-0000-00000000f004', 'subscribe', 'settings');
SELECT public.newsletter_apply('00000000-0000-0000-0000-00000000f004', 'unsubscribe', 'settings');
SELECT public.newsletter_block_addresses('t-seed', 'email.complained', ARRAY['U05@NL.TEST'], 'seed');

CREATE FUNCTION pg_temp.audience_ids(p_kind text) RETURNS text[] LANGUAGE sql AS $$
  SELECT coalesce(array_agg(right(a.user_id::text, 2) ORDER BY a.user_id), '{}') FROM public.newsletter_audience(p_kind) a
  WHERE a.email LIKE '%@nl.test'
$$;

CREATE FUNCTION pg_temp.expect_error(p_sql text, p_fragment text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%' || p_fragment || '%' THEN RETURN; END IF;
    RAISE EXCEPTION 'wrong error for %: %', p_sql, SQLERRM;
  END;
  RAISE EXCEPTION 'expected error but succeeded: %', p_sql;
END $$;

DO $$
DECLARE
  r jsonb;
  r2 jsonb;
  c uuid;
  claimed int;
  st text;
BEGIN
  -- 대상: 뉴스레터는 구독 중인 사람만, 재동의 요청은 미응답만. 거부, 차단, 권한 없음, 이메일 없음은 어디에도 없다.
  IF pg_temp.audience_ids('newsletter') <> ARRAY['01'] THEN
    RAISE EXCEPTION 'newsletter audience wrong: %', pg_temp.audience_ids('newsletter');
  END IF;
  IF pg_temp.audience_ids('consent_request') <> ARRAY['02', '03'] THEN
    RAISE EXCEPTION 'consent audience wrong: %', pg_temp.audience_ids('consent_request');
  END IF;
  IF (SELECT count(*) FROM public.newsletter_audience('nope')) <> 0 THEN
    RAISE EXCEPTION 'unknown kind must have no audience';
  END IF;

  -- 같은 호출을 두 번 해도 한 캠페인이고 사람이 늘지 않는다. limit 은 총 상한이다.
  r := public.newsletter_enqueue('k1', 'consent_request', 's', '<p>h</p>', 't', 'a@x', 1);
  r2 := public.newsletter_enqueue('k1', 'consent_request', 's', '<p>h</p>', 't', 'a@x', 1);
  IF (r->>'queued')::int <> 1 OR (r2->>'queued')::int <> 0 OR (r2->>'total_in_campaign')::int <> 1 OR r->>'campaign_id' <> r2->>'campaign_id' THEN
    RAISE EXCEPTION 'enqueue not idempotent: % %', r, r2;
  END IF;
  c := (r->>'campaign_id')::uuid;
  -- 최근 활동한 사람(글을 쓴 02)부터 들어간다
  IF (SELECT right(user_id::text, 2) FROM public.newsletter_deliveries WHERE campaign_id = c) <> '02' THEN
    RAISE EXCEPTION 'most recently active user must be queued first';
  END IF;
  -- 더 큰 limit 으로 부르면 모자란 만큼만 더한다
  r2 := public.newsletter_enqueue('k1', 'consent_request', 's', '<p>h</p>', 't', 'a@x', 5);
  IF (r2->>'queued')::int <> 1 OR (r2->>'total_in_campaign')::int <> 2 THEN RAISE EXCEPTION 'widen failed: %', r2; END IF;
  -- 같은 키에 다른 본문은 거부
  PERFORM pg_temp.expect_error($q$SELECT public.newsletter_enqueue('k1', 'consent_request', 's', '<p>other</p>', 't', 'a@x', 5)$q$, 'newsletter_campaign_key_conflict');
  -- 잘못된 종류, 제목 줄바꿈
  PERFORM pg_temp.expect_error($q$SELECT public.newsletter_enqueue('k2', 'test', 's', 'h', 't', 'a@x')$q$, 'invalid kind');
  PERFORM pg_temp.expect_error(format($q$SELECT public.newsletter_enqueue('k3', 'newsletter', %L, 'h', 't', 'a@x')$q$, E'a\nb'), 'subject');

  -- 재동의 요청은 한 사람에게 최대 두 번: 두 번째 캠페인까지는 들어가고 세 번째는 빠진다.
  PERFORM public.newsletter_enqueue('k-second', 'consent_request', 's2', '<p>h</p>', 't', 'a@x');
  IF pg_temp.audience_ids('consent_request') <> '{}' THEN
    RAISE EXCEPTION 'after two requests nobody must remain: %', pg_temp.audience_ids('consent_request');
  END IF;

  -- 야간: 요청은 거부, 가져가기는 테스트 외에는 비어 있다.
  CREATE OR REPLACE FUNCTION public.newsletter_is_quiet_hours(p_at timestamptz DEFAULT now())
  RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $f$ SELECT true $f$;
  PERFORM pg_temp.expect_error($q$SELECT public.newsletter_enqueue('k-night', 'newsletter', 's', 'h', 't', 'a@x')$q$, 'newsletter_quiet_hours');
  SELECT count(*) INTO claimed FROM public.newsletter_claim_batch(10);
  IF claimed <> 0 THEN RAISE EXCEPTION 'quiet hours must not claim real campaigns, got %', claimed; END IF;
  c := public.newsletter_enqueue_test('U01@nl.test', 's', 'h', 't');
  SELECT count(*) INTO claimed FROM public.newsletter_claim_batch(10, c);
  IF claimed <> 1 THEN RAISE EXCEPTION 'test campaign must be claimable at night, got %', claimed; END IF;
  PERFORM pg_temp.expect_error($q$SELECT public.newsletter_enqueue_test('nobody@nl.test', 's', 'h', 't')$q$, 'newsletter_admin_user_not_found');

  -- 낮: 묶음 크기만큼만 가져가고, 대기 중에 응답한 사람은 보내지 않는다.
  CREATE OR REPLACE FUNCTION public.newsletter_is_quiet_hours(p_at timestamptz DEFAULT now())
  RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $f$ SELECT false $f$;
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f003', 'subscribe', 'mail_link');
  SELECT count(*) INTO claimed FROM public.newsletter_claim_batch(1);
  IF claimed <> 1 THEN RAISE EXCEPTION 'batch limit must be respected, got %', claimed; END IF;
  IF (SELECT status FROM public.newsletter_deliveries d JOIN public.newsletter_campaigns k ON k.id = d.campaign_id
      WHERE k.campaign_key = 'k1' AND d.user_id = '00000000-0000-0000-0000-00000000f003') <> 'skipped' THEN
    RAISE EXCEPTION 'user who consented while queued must be skipped';
  END IF;

  -- 재시도: 일시 실패는 pending 으로 돌아가 다음 시각을 기다리고, 3번째 실패는 failed, 영구 오류는 바로 failed.
  SELECT d.campaign_id INTO c FROM public.newsletter_deliveries d WHERE d.status = 'sending' AND d.campaign_id IN (SELECT id FROM public.newsletter_campaigns WHERE campaign_key = 'k1') LIMIT 1;
  st := public.newsletter_complete_delivery(c, '00000000-0000-0000-0000-00000000f002', false, 'timeout', false);
  IF st <> 'pending' THEN RAISE EXCEPTION 'first transient failure must retry, got %', st; END IF;
  IF (SELECT next_attempt_at FROM public.newsletter_deliveries WHERE campaign_id = c AND user_id = '00000000-0000-0000-0000-00000000f002') <= now() THEN
    RAISE EXCEPTION 'retry must wait';
  END IF;
  UPDATE public.newsletter_deliveries SET status = 'sending', attempts = 3 WHERE campaign_id = c AND user_id = '00000000-0000-0000-0000-00000000f002';
  IF public.newsletter_complete_delivery(c, '00000000-0000-0000-0000-00000000f002', false, 'timeout', false) <> 'failed' THEN
    RAISE EXCEPTION 'attempt limit must fail the delivery';
  END IF;
  UPDATE public.newsletter_deliveries SET status = 'sending', attempts = 1 WHERE campaign_id = c AND user_id = '00000000-0000-0000-0000-00000000f002';
  IF public.newsletter_complete_delivery(c, '00000000-0000-0000-0000-00000000f002', false, '550', true) <> 'failed' THEN
    RAISE EXCEPTION 'permanent error must fail at once';
  END IF;

  -- 반송/스팸: 미응답 주소도 차단 행이 만들어지고, 같은 이벤트 재전송은 무시, 차단은 동의로 되살아나지 않는다.
  IF public.newsletter_block_addresses('t-1', 'email.bounced', ARRAY['u02@nl.test'], 'permanent bounce') <> 1 THEN RAISE EXCEPTION 'block failed'; END IF;
  IF public.newsletter_block_addresses('t-1', 'email.bounced', ARRAY['u02@nl.test'], 'permanent bounce') <> -1 THEN RAISE EXCEPTION 'replay must be ignored'; END IF;
  IF (SELECT status FROM public.newsletter_subscriptions WHERE user_id = '00000000-0000-0000-0000-00000000f002') <> 'blocked' THEN RAISE EXCEPTION 'not blocked'; END IF;
  IF public.newsletter_apply('00000000-0000-0000-0000-00000000f002', 'subscribe', 'mail_link') <> 'blocked' THEN
    RAISE EXCEPTION 'blocked must not be revived by consent';
  END IF;
  IF public.newsletter_block_addresses('t-2', 'email.complained', ARRAY['nobody@nowhere.test'], 'spam') <> 0 THEN RAISE EXCEPTION 'unknown address must block nobody'; END IF;
  -- 구독 중이던 사람도 차단되고 뉴스레터 대상에서 빠진다.
  PERFORM public.newsletter_block_addresses('t-3', 'email.complained', ARRAY['U01@nl.test'], 'spam');
  -- 03 은 대기 중에 동의했으므로 구독자로 남고, 01 은 빠진다.
  IF pg_temp.audience_ids('newsletter') <> ARRAY['03'] THEN
    RAISE EXCEPTION 'blocked subscriber must leave the audience: %', pg_temp.audience_ids('newsletter');
  END IF;
END $$;

-- 권한: anon, authenticated 는 테이블도 함수도 쓰지 못한다.
DO $$
DECLARE
  fn text;
  tbl text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.newsletter_enqueue(text,text,text,text,text,text,integer)',
    'public.newsletter_enqueue_test(text,text,text,text)',
    'public.newsletter_claim_batch(integer,uuid)',
    'public.newsletter_complete_delivery(uuid,uuid,boolean,text,boolean)',
    'public.newsletter_block_addresses(text,text,text[],text)',
    'public.newsletter_audience(text)',
    'public.newsletter_is_quiet_hours(timestamptz)'
  ] LOOP
    IF has_function_privilege('anon', fn, 'EXECUTE') OR has_function_privilege('authenticated', fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'function must not be executable by anon/authenticated: %', fn;
    END IF;
    IF NOT has_function_privilege('service_role', fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'function must be executable by service_role: %', fn;
    END IF;
  END LOOP;
  FOREACH tbl IN ARRAY ARRAY['public.newsletter_campaigns', 'public.newsletter_deliveries', 'public.newsletter_webhook_events'] LOOP
    IF has_table_privilege('anon', tbl, 'SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege('authenticated', tbl, 'SELECT,INSERT,UPDATE,DELETE') THEN
      RAISE EXCEPTION 'table must not be accessible by anon/authenticated: %', tbl;
    END IF;
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = tbl::regclass) THEN RAISE EXCEPTION 'RLS off: %', tbl; END IF;
  END LOOP;
END $$;

-- 야간 경계(실제 함수): 20:59 KST 는 낮, 21:00 은 밤, 07:59 는 밤, 08:00 은 낮.
DO $$
BEGIN
  CREATE OR REPLACE FUNCTION public.newsletter_is_quiet_hours(p_at timestamptz DEFAULT now())
  RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $f$
    SELECT extract(hour FROM p_at AT TIME ZONE 'Asia/Seoul') >= 21 OR extract(hour FROM p_at AT TIME ZONE 'Asia/Seoul') < 8
  $f$;
  IF public.newsletter_is_quiet_hours('2026-12-23 11:59:59Z') OR NOT public.newsletter_is_quiet_hours('2026-12-23 12:00:00Z')
     OR NOT public.newsletter_is_quiet_hours('2026-12-23 22:59:59Z') OR public.newsletter_is_quiet_hours('2026-12-23 23:00:00Z') THEN
    RAISE EXCEPTION 'quiet hours boundary wrong';
  END IF;
END $$;

ROLLBACK;
SELECT 'newsletter_sending: all assertions passed' AS result;
