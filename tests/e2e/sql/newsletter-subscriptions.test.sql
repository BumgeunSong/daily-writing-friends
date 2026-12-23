-- SQL tests for migration 20261223000000_add_newsletter_subscriptions.
--
-- Run with:
--   docker exec -i supabase_db_DailyWritingFriends \
--     psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
--     < tests/e2e/sql/newsletter-subscriptions.test.sql
--
-- 1) 상태 전이: 동의, 수신 거부, 재동의, 이미 처리된 요청, 차단은 되살리지 않음, 이메일 없음.
-- 2) 직접 공격: anon 접근, 다른 사용자 읽기/쓰기, 테이블 직접 쓰기, OAuth 토큰, service_role 전용 함수.

BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, email_confirmed_at, created_at, updated_at)
VALUES
  ('f0000000-0000-0000-0000-00000000000a'::uuid, '00000000-0000-0000-0000-000000000000'::uuid, 'nl-a@example.com', 'authenticated', 'authenticated', now(), now(), now()),
  ('f0000000-0000-0000-0000-00000000000b'::uuid, '00000000-0000-0000-0000-000000000000'::uuid, 'nl-b@example.com', 'authenticated', 'authenticated', now(), now(), now()),
  ('f0000000-0000-0000-0000-00000000000c'::uuid, '00000000-0000-0000-0000-000000000000'::uuid, 'nl-c@example.com', 'authenticated', 'authenticated', now(), now(), now());
INSERT INTO public.users (id, real_name, nickname, email, onboarding_complete)
VALUES
  ('f0000000-0000-0000-0000-00000000000a'::uuid, 'A', 'nl-a', 'nl-a@example.com', true),
  ('f0000000-0000-0000-0000-00000000000b'::uuid, 'B', 'nl-b', 'nl-b@example.com', true),
  ('f0000000-0000-0000-0000-00000000000c'::uuid, 'C', 'nl-c', NULL, true);

-- 1) 상태 전이 (postgres 로 실행, newsletter_apply 직접 호출)
DO $$
DECLARE
  a uuid := 'f0000000-0000-0000-0000-00000000000a';
  c uuid := 'f0000000-0000-0000-0000-00000000000c';
  v_consented timestamptz;
BEGIN
  IF public.newsletter_apply(a, 'subscribe', 'mail_link') <> 'subscribed' THEN RAISE EXCEPTION 'subscribe failed'; END IF;
  SELECT consented_at INTO v_consented FROM public.newsletter_subscriptions WHERE user_id = a;
  IF v_consented IS NULL THEN RAISE EXCEPTION 'consented_at not recorded'; END IF;

  -- 같은 요청을 다시 해도 오류 없이 현재 상태, 기록은 한 건, 동의 시각은 그대로
  PERFORM pg_sleep(0.01);
  IF public.newsletter_apply(a, 'subscribe', 'settings') <> 'subscribed' THEN RAISE EXCEPTION 'repeat subscribe failed'; END IF;
  IF (SELECT consented_at FROM public.newsletter_subscriptions WHERE user_id = a) <> v_consented THEN
    RAISE EXCEPTION 'repeat subscribe must not overwrite consented_at';
  END IF;
  IF (SELECT consent_source FROM public.newsletter_subscriptions WHERE user_id = a) <> 'mail_link' THEN
    RAISE EXCEPTION 'repeat subscribe must not overwrite consent_source';
  END IF;
  IF (SELECT count(*) FROM public.newsletter_subscription_events WHERE user_id = a) <> 1 THEN
    RAISE EXCEPTION 'repeat subscribe must not add an event';
  END IF;
  IF (SELECT email FROM public.newsletter_subscriptions WHERE user_id = a) <> 'nl-a@example.com' THEN
    RAISE EXCEPTION 'email not recorded';
  END IF;

  IF public.newsletter_apply(a, 'unsubscribe', 'mail_app') <> 'unsubscribed' THEN RAISE EXCEPTION 'unsubscribe failed'; END IF;
  IF (SELECT unsubscribe_source FROM public.newsletter_subscriptions WHERE user_id = a) <> 'mail_app' THEN
    RAISE EXCEPTION 'unsubscribe_source not recorded';
  END IF;
  IF public.newsletter_apply(a, 'unsubscribe', 'mail_link') <> 'unsubscribed' THEN RAISE EXCEPTION 'repeat unsubscribe failed'; END IF;
  IF (SELECT unsubscribe_source FROM public.newsletter_subscriptions WHERE user_id = a) <> 'mail_app' THEN
    RAISE EXCEPTION 'repeat unsubscribe must not overwrite the source';
  END IF;

  -- 수신 거부 뒤 다시 동의
  IF public.newsletter_apply(a, 'subscribe', 'mail_link') <> 'subscribed' THEN RAISE EXCEPTION 're-subscribe failed'; END IF;
  IF EXISTS (SELECT 1 FROM public.newsletter_subscriptions WHERE user_id = a AND (unsubscribed_at IS NOT NULL OR unsubscribe_source IS NOT NULL)) THEN
    RAISE EXCEPTION 're-subscribe must clear the previous unsubscribe record';
  END IF;
  IF (SELECT count(*) FROM public.newsletter_subscription_events WHERE user_id = a) <> 3 THEN
    RAISE EXCEPTION 'expected 3 events (subscribe, unsubscribe, subscribe)';
  END IF;

  -- 차단은 동의로도 거부로도 바뀌지 않는다
  UPDATE public.newsletter_subscriptions SET status = 'blocked' WHERE user_id = a;
  IF public.newsletter_apply(a, 'subscribe', 'mail_link') <> 'blocked' THEN RAISE EXCEPTION 'blocked must not be revived'; END IF;
  IF public.newsletter_apply(a, 'unsubscribe', 'mail_app') <> 'blocked' THEN RAISE EXCEPTION 'blocked must stay blocked'; END IF;

  -- 이메일 없는 사용자와 없는 사용자는 대상에서 제외
  IF public.newsletter_apply(c, 'subscribe', 'mail_link') <> 'no_email' THEN RAISE EXCEPTION 'no-email user must be excluded'; END IF;
  IF public.newsletter_apply('f0000000-0000-0000-0000-0000000000ff', 'subscribe', 'mail_link') <> 'no_email' THEN RAISE EXCEPTION 'unknown user must be excluded'; END IF;
  IF EXISTS (SELECT 1 FROM public.newsletter_subscriptions WHERE user_id = c) THEN RAISE EXCEPTION 'no row for no-email user'; END IF;

  -- 행이 없는 사용자의 수신 거부는 기록한다
  IF public.newsletter_apply('f0000000-0000-0000-0000-00000000000b', 'unsubscribe', 'mail_app') <> 'unsubscribed' THEN
    RAISE EXCEPTION 'unsubscribe without row failed';
  END IF;
  DELETE FROM public.newsletter_subscriptions WHERE user_id = 'f0000000-0000-0000-0000-00000000000b';

  -- 잘못된 값
  BEGIN
    PERFORM public.newsletter_apply(a, 'delete', 'mail_link');
    RAISE EXCEPTION 'invalid action accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
END $$;

UPDATE public.newsletter_subscriptions SET status = 'subscribed' WHERE user_id = 'f0000000-0000-0000-0000-00000000000a';

-- 2) anon
SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN PERFORM 1 FROM public.newsletter_subscriptions; RAISE EXCEPTION 'anon read allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.newsletter_apply('f0000000-0000-0000-0000-00000000000a', 'unsubscribe', 'mail_link'); RAISE EXCEPTION 'anon apply allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.set_my_newsletter_subscription(true, 'settings'); RAISE EXCEPTION 'anon toggle allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- 2) authenticated B: 다른 사용자(A)의 상태를 읽지 못하고, 직접 쓰지 못한다
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"f0000000-0000-0000-0000-00000000000b","role":"authenticated"}';
DO $$
BEGIN
  IF (SELECT count(*) FROM public.newsletter_subscriptions) <> 0 THEN RAISE EXCEPTION 'B can read A row'; END IF;
  BEGIN
    INSERT INTO public.newsletter_subscriptions (user_id, email, status) VALUES ('f0000000-0000-0000-0000-00000000000b', 'x@example.com', 'subscribed');
    RAISE EXCEPTION 'direct insert allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.newsletter_subscriptions SET status = 'unsubscribed' WHERE user_id = 'f0000000-0000-0000-0000-00000000000a';
    RAISE EXCEPTION 'direct update allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM public.newsletter_subscription_events; RAISE EXCEPTION 'events readable';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.newsletter_apply('f0000000-0000-0000-0000-00000000000a', 'unsubscribe', 'mail_link'); RAISE EXCEPTION 'authenticated can call newsletter_apply';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.set_my_newsletter_subscription(true, 'mail_link'); RAISE EXCEPTION 'source spoof accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

  -- 본인 토글은 본인 행에만 닿는다
  IF public.set_my_newsletter_subscription(true, 'settings') <> 'subscribed' THEN RAISE EXCEPTION 'own toggle failed'; END IF;
  IF (SELECT count(*) FROM public.newsletter_subscriptions) <> 1 THEN RAISE EXCEPTION 'B must read only own row'; END IF;
END $$;

-- 2) authenticated A + OAuth client_id: 읽기는 되고 토글은 거부
SET LOCAL request.jwt.claims = '{"sub":"f0000000-0000-0000-0000-00000000000a","role":"authenticated","client_id":"11111111-1111-1111-1111-111111111111"}';
DO $$
BEGIN
  IF (SELECT count(*) FROM public.newsletter_subscriptions) <> 1 THEN RAISE EXCEPTION 'OAuth lost read access'; END IF;
  BEGIN PERFORM public.set_my_newsletter_subscription(false, 'settings'); RAISE EXCEPTION 'OAuth token changed subscription';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

DO $$
BEGIN
  IF (SELECT status FROM public.newsletter_subscriptions WHERE user_id = 'f0000000-0000-0000-0000-00000000000a') <> 'subscribed' THEN
    RAISE EXCEPTION 'A status changed by an attacker';
  END IF;
END $$;

ROLLBACK;
