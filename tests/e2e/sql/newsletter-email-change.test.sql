-- SQL tests for migration 20261226000000_add_newsletter_email_change.
--
-- Run with:
--   docker exec -i supabase_db_DailyWritingFriends \
--     psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
--     < tests/e2e/sql/newsletter-email-change.test.sql
--
-- 1) 요청: 새 주소 대기, 이전 주소 유지, 같은 주소/잘못된 주소/간격/하루 상한 거부, 주소를 바꾸면 요청 id 교체.
-- 2) 확인: 주소 변경, 구독 꺼짐/미응답/차단에서 한 번에 구독, 이미 구독이면 동의 시각 유지, 죽은 요청 id 거부, 이메일 없음에서 첫 등록.
-- 3) 직접 공격: anon, 다른 사용자, 테이블 직접 쓰기, 함수 직접 호출.

BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, email_confirmed_at, created_at, updated_at)
VALUES
  ('f1000000-0000-0000-0000-00000000000a'::uuid, '00000000-0000-0000-0000-000000000000'::uuid, 'ec-a@example.com', 'authenticated', 'authenticated', now(), now(), now()),
  ('f1000000-0000-0000-0000-00000000000b'::uuid, '00000000-0000-0000-0000-000000000000'::uuid, 'ec-b@example.com', 'authenticated', 'authenticated', now(), now(), now()),
  ('f1000000-0000-0000-0000-00000000000c'::uuid, '00000000-0000-0000-0000-000000000000'::uuid, 'ec-c@example.com', 'authenticated', 'authenticated', now(), now(), now());
INSERT INTO public.users (id, real_name, nickname, email, onboarding_complete)
VALUES
  ('f1000000-0000-0000-0000-00000000000a'::uuid, 'A', 'ec-a', 'ec-a@example.com', true),
  ('f1000000-0000-0000-0000-00000000000b'::uuid, 'B', 'ec-b', 'ec-b@example.com', true),
  ('f1000000-0000-0000-0000-00000000000c'::uuid, 'C', 'ec-c', NULL, true);

-- 1) 요청
DO $$
DECLARE
  a uuid := 'f1000000-0000-0000-0000-00000000000a';
  r record;
  v_first uuid;
BEGIN
  SELECT * INTO r FROM public.newsletter_email_change_request(a, '  new-a@example.com ');
  IF r.outcome <> 'sent' OR r.new_email <> 'new-a@example.com' THEN RAISE EXCEPTION 'request failed: %', r.outcome; END IF;
  v_first := r.request_id;
  IF (SELECT email FROM public.users WHERE id = a) <> 'ec-a@example.com' THEN
    RAISE EXCEPTION 'users.email must not change before confirmation';
  END IF;

  -- 60초 안의 재요청은 막힌다
  IF (SELECT outcome FROM public.newsletter_email_change_request(a, NULL)) <> 'throttled' THEN
    RAISE EXCEPTION 'resend within 60s must be throttled';
  END IF;

  -- 간격이 지나면 같은 요청 id 로 다시 보낸다(이전 링크도 산다)
  UPDATE public.newsletter_email_change_sends SET created_at = now() - interval '2 minutes' WHERE user_id = a;
  SELECT * INTO r FROM public.newsletter_email_change_request(a, NULL);
  IF r.outcome <> 'sent' OR r.request_id <> v_first THEN RAISE EXCEPTION 'resend must keep the request id'; END IF;

  -- 다른 주소로 바꿔 요청하면 새 요청 id 가 되어 이전 링크가 죽는다
  UPDATE public.newsletter_email_change_sends SET created_at = now() - interval '2 minutes' WHERE user_id = a;
  SELECT * INTO r FROM public.newsletter_email_change_request(a, 'other-a@example.com');
  IF r.outcome <> 'sent' OR r.request_id = v_first THEN RAISE EXCEPTION 'new address must get a new request id'; END IF;
  IF (SELECT count(*) FROM public.newsletter_email_changes WHERE user_id = a) <> 1 THEN
    RAISE EXCEPTION 'one pending change per user';
  END IF;
  IF public.newsletter_email_change_confirm(a, v_first) <> 'stale' THEN RAISE EXCEPTION 'old request id must be stale'; END IF;
  IF (SELECT email FROM public.users WHERE id = a) <> 'ec-a@example.com' THEN RAISE EXCEPTION 'stale confirm changed the address'; END IF;

  -- 같은 주소(대소문자 무시), 잘못된 형식
  UPDATE public.newsletter_email_change_sends SET created_at = now() - interval '2 minutes' WHERE user_id = a;
  IF (SELECT outcome FROM public.newsletter_email_change_request(a, 'EC-A@example.com')) <> 'unchanged' THEN
    RAISE EXCEPTION 'same address must be unchanged';
  END IF;
  IF (SELECT outcome FROM public.newsletter_email_change_request(a, 'not-an-email')) <> 'invalid_email' THEN
    RAISE EXCEPTION 'bad format must be invalid';
  END IF;
  IF (SELECT outcome FROM public.newsletter_email_change_request(a, E'x@example.com\nBcc: y@example.com')) <> 'invalid_email' THEN
    RAISE EXCEPTION 'header injection must be invalid';
  END IF;
  IF (SELECT outcome FROM public.newsletter_email_change_request(a, 'evil<victim@example.com>')) <> 'invalid_email' THEN
    RAISE EXCEPTION 'display-name form must be invalid';
  END IF;
  IF (SELECT outcome FROM public.newsletter_email_change_request(a, 'a,b@example.com')) <> 'invalid_email' THEN
    RAISE EXCEPTION 'multiple recipients must be invalid';
  END IF;
  -- 거절된 요청은 발송 기록을 남기지 않는다
  IF (SELECT count(*) FROM public.newsletter_email_change_sends WHERE user_id = a AND email IN ('not-an-email', 'EC-A@example.com')) <> 0 THEN
    RAISE EXCEPTION 'rejected requests must not be logged as sends';
  END IF;

  -- 같은 주소로 계정을 바꿔 가며 요청해도 주소 단위로 막힌다(1시간 3통)
  INSERT INTO public.newsletter_email_change_sends (user_id, email, created_at)
  SELECT 'f1000000-0000-0000-0000-00000000000b', 'victim@example.com', now() - interval '2 minutes' FROM generate_series(1, 3);
  IF (SELECT outcome FROM public.newsletter_email_change_request(a, 'VICTIM@example.com')) <> 'throttled' THEN
    RAISE EXCEPTION 'per-address hourly cap must throttle across accounts';
  END IF;
  DELETE FROM public.newsletter_email_change_sends WHERE email = 'victim@example.com';
  INSERT INTO public.newsletter_email_change_sends (user_id, email, created_at)
  SELECT 'f1000000-0000-0000-0000-00000000000b', 'victim@example.com', now() - interval '3 hours' FROM generate_series(1, 5);
  IF (SELECT outcome FROM public.newsletter_email_change_request(a, 'victim@example.com')) <> 'throttled' THEN
    RAISE EXCEPTION 'per-address daily cap must throttle across accounts';
  END IF;
  DELETE FROM public.newsletter_email_change_sends WHERE email = 'victim@example.com';
  DELETE FROM public.newsletter_email_changes WHERE user_id = a;

  -- 하루 상한 10통: 9통까지는 허용, 10통이면 거절
  DELETE FROM public.newsletter_email_change_sends WHERE user_id = a;
  INSERT INTO public.newsletter_email_change_sends (user_id, email, created_at)
  SELECT a, 'x' || g || '@example.com', now() - interval '2 minutes' FROM generate_series(1, 9) AS g;
  IF (SELECT outcome FROM public.newsletter_email_change_request(a, 'cap-ok@example.com')) <> 'sent' THEN
    RAISE EXCEPTION 'ninth-to-tenth send must still be allowed';
  END IF;
  UPDATE public.newsletter_email_change_sends SET created_at = now() - interval '2 minutes' WHERE user_id = a;
  INSERT INTO public.newsletter_email_change_sends (user_id, email, created_at)
  SELECT a, 'y' || g || '@example.com', now() - interval '2 minutes' FROM generate_series(1, 1) AS g;
  IF (SELECT outcome FROM public.newsletter_email_change_request(a, 'cap@example.com')) <> 'throttled' THEN
    RAISE EXCEPTION 'daily cap must throttle';
  END IF;

  -- 대기 없음
  IF (SELECT outcome FROM public.newsletter_email_change_request('f1000000-0000-0000-0000-00000000000b', NULL)) <> 'no_pending' THEN
    RAISE EXCEPTION 'resend without pending must be no_pending';
  END IF;

  -- 취소하면 대기 행이 사라지고, 취소 전 요청 id 로는 확인되지 않는다
  v_first := (SELECT id FROM public.newsletter_email_changes WHERE user_id = a);
  PERFORM public.newsletter_email_change_cancel(a);
  IF EXISTS (SELECT 1 FROM public.newsletter_email_changes WHERE user_id = a) THEN RAISE EXCEPTION 'cancel failed'; END IF;
  IF v_first IS NULL OR public.newsletter_email_change_confirm(a, v_first) <> 'stale' THEN
    RAISE EXCEPTION 'canceled request id must be stale';
  END IF;
END $$;

-- 2) 확인
DO $$
DECLARE
  a uuid := 'f1000000-0000-0000-0000-00000000000a';
  b uuid := 'f1000000-0000-0000-0000-00000000000b';
  c uuid := 'f1000000-0000-0000-0000-00000000000c';
  v_id uuid;
  v_consented timestamptz;
BEGIN
  DELETE FROM public.newsletter_email_change_sends;

  -- 미응답: 확인하면 주소가 바뀌고 한 번에 구독된다
  SELECT request_id INTO v_id FROM public.newsletter_email_change_request(a, 'new-a@example.com');
  IF public.newsletter_email_change_confirm(a, v_id) <> 'confirmed' THEN RAISE EXCEPTION 'confirm failed'; END IF;
  IF (SELECT email FROM public.users WHERE id = a) <> 'new-a@example.com' THEN RAISE EXCEPTION 'address not changed'; END IF;
  IF (SELECT status || '/' || email || '/' || consent_source FROM public.newsletter_subscriptions WHERE user_id = a)
     <> 'subscribed/new-a@example.com/mail_link' THEN
    RAISE EXCEPTION 'confirm must subscribe the new address';
  END IF;
  IF (SELECT count(*) FROM public.newsletter_subscription_events WHERE user_id = a AND action = 'subscribe' AND source = 'mail_link') <> 1 THEN
    RAISE EXCEPTION 'subscribe event missing';
  END IF;
  IF EXISTS (SELECT 1 FROM public.newsletter_email_changes WHERE user_id = a) THEN RAISE EXCEPTION 'pending must be consumed'; END IF;
  -- 같은 링크를 다시 눌러도 죽어 있다
  IF public.newsletter_email_change_confirm(a, v_id) <> 'stale' THEN RAISE EXCEPTION 'used link must be stale'; END IF;

  -- 수신 거부 중: 확인하면 다시 구독
  PERFORM public.newsletter_apply(b, 'subscribe', 'settings');
  PERFORM public.newsletter_apply(b, 'unsubscribe', 'settings');
  SELECT request_id INTO v_id FROM public.newsletter_email_change_request(b, 'new-b@example.com');
  PERFORM public.newsletter_email_change_confirm(b, v_id);
  IF (SELECT status FROM public.newsletter_subscriptions WHERE user_id = b) <> 'subscribed' THEN
    RAISE EXCEPTION 'unsubscribed user must be subscribed by confirm';
  END IF;
  IF (SELECT unsubscribed_at FROM public.newsletter_subscriptions WHERE user_id = b) IS NOT NULL THEN
    RAISE EXCEPTION 'confirm must clear unsubscribed_at';
  END IF;

  -- 이미 구독 중: 동의 시각을 지키고 주소만 바뀐다
  -- 한 트랜잭션 안이라 now() 가 고정이다. 동의 시각을 과거로 돌려 두어야 덮어쓰기를 잡는다.
  UPDATE public.newsletter_subscriptions SET consented_at = now() - interval '1 day' WHERE user_id = b;
  SELECT consented_at INTO v_consented FROM public.newsletter_subscriptions WHERE user_id = b;
  DELETE FROM public.newsletter_email_change_sends WHERE user_id = b;
  SELECT request_id INTO v_id FROM public.newsletter_email_change_request(b, 'newer-b@example.com');
  PERFORM public.newsletter_email_change_confirm(b, v_id);
  IF (SELECT consented_at FROM public.newsletter_subscriptions WHERE user_id = b) <> v_consented THEN
    RAISE EXCEPTION 'consented_at must be kept';
  END IF;
  IF (SELECT email FROM public.newsletter_subscriptions WHERE user_id = b) <> 'newer-b@example.com' THEN
    RAISE EXCEPTION 'subscription email must follow';
  END IF;
  IF (SELECT count(*) FROM public.newsletter_subscription_events WHERE user_id = b AND action = 'subscribe') <> 2 THEN
    RAISE EXCEPTION 'already-subscribed confirm must not add a subscribe event';
  END IF;

  -- 차단된 주소: 새 주소로 바꾸면 풀린다
  UPDATE public.newsletter_subscriptions SET status = 'blocked', blocked_at = now(), blocked_reason = 'bounce' WHERE user_id = b;
  DELETE FROM public.newsletter_email_change_sends WHERE user_id = b;
  SELECT request_id INTO v_id FROM public.newsletter_email_change_request(b, 'fresh-b@example.com');
  PERFORM public.newsletter_email_change_confirm(b, v_id);
  IF (SELECT status || coalesce(blocked_reason, '-') FROM public.newsletter_subscriptions WHERE user_id = b) <> 'subscribed-' THEN
    RAISE EXCEPTION 'new address must clear the block';
  END IF;

  -- 이메일 없음: 첫 등록도 확인을 거친다
  SELECT request_id INTO v_id FROM public.newsletter_email_change_request(c, 'first-c@example.com');
  IF (SELECT email FROM public.users WHERE id = c) IS NOT NULL THEN RAISE EXCEPTION 'first registration must wait for confirmation'; END IF;
  PERFORM public.newsletter_email_change_confirm(c, v_id);
  IF (SELECT email FROM public.users WHERE id = c) <> 'first-c@example.com' THEN RAISE EXCEPTION 'first registration failed'; END IF;
  IF (SELECT status FROM public.newsletter_subscriptions WHERE user_id = c) <> 'subscribed' THEN RAISE EXCEPTION 'first registration must subscribe'; END IF;

  -- 다른 사용자의 요청 id 로는 확인되지 않는다
  DELETE FROM public.newsletter_email_change_sends WHERE user_id = a;
  SELECT request_id INTO v_id FROM public.newsletter_email_change_request(a, 'again-a@example.com');
  IF public.newsletter_email_change_confirm(c, v_id) <> 'stale' THEN RAISE EXCEPTION 'foreign request id must be stale'; END IF;
END $$;

-- 3) 직접 공격
-- 다른 사용자의 대기 행이 있어야 본인 행만 보이는지 가려진다.
INSERT INTO public.newsletter_email_changes (user_id, new_email)
VALUES ('f1000000-0000-0000-0000-00000000000b', 'b-pending@example.com');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"f1000000-0000-0000-0000-00000000000a","role":"authenticated"}';
DO $$
DECLARE v_count int;
BEGIN
  SELECT count(*) INTO v_count FROM public.newsletter_email_changes;
  IF v_count <> 1 THEN RAISE EXCEPTION 'user must read only own pending change, saw %', v_count; END IF;
  IF (SELECT new_email FROM public.newsletter_email_changes) <> 'again-a@example.com' THEN RAISE EXCEPTION 'wrong row visible'; END IF;

  BEGIN
    INSERT INTO public.newsletter_email_changes (user_id, new_email) VALUES ('f1000000-0000-0000-0000-00000000000a', 'evil@example.com');
    RAISE EXCEPTION 'direct insert must be denied';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.newsletter_email_changes SET new_email = 'evil@example.com';
    RAISE EXCEPTION 'direct update must be denied';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.newsletter_email_change_confirm('f1000000-0000-0000-0000-00000000000a', gen_random_uuid());
    RAISE EXCEPTION 'confirm must be service_role only';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.newsletter_email_change_request('f1000000-0000-0000-0000-00000000000a', 'evil@example.com');
    RAISE EXCEPTION 'request must be service_role only';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM count(*) FROM public.newsletter_email_change_sends;
    RAISE EXCEPTION 'sends log must be unreadable';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

RESET ROLE;
SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM count(*) FROM public.newsletter_email_changes;
    RAISE EXCEPTION 'anon must not read';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.newsletter_email_change_cancel('f1000000-0000-0000-0000-00000000000a');
    RAISE EXCEPTION 'anon must not cancel';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

RESET ROLE;
ROLLBACK;
SELECT 'newsletter-email-change SQL tests passed' AS result;
