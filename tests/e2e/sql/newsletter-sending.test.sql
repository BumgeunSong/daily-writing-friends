-- Regression test for 뉴스레터 발송: 대상 계산, 멱등 대기열, 야간 규칙, 묶음 가져가기, 재시도, 반송/스팸 차단, 권한.
-- Runs inside a transaction and rolls back.
--
--   docker exec -i supabase_db_<project> psql -U postgres -v ON_ERROR_STOP=1 \
--     < tests/e2e/sql/newsletter-sending.test.sql
--
-- Any failed assertion raises and aborts the script with a non-zero exit code.

BEGIN;

SET LOCAL session_replication_role = replica;

-- 야간 경계는 실제 마이그레이션의 함수로 먼저 확인한다: 20:59 KST 는 낮, 21:00 은 밤, 07:59 는 밤, 08:00 은 낮.
DO $$
BEGIN
  IF public.newsletter_is_quiet_hours('2026-12-23 11:59:59Z') OR NOT public.newsletter_is_quiet_hours('2026-12-23 12:00:00Z')
     OR NOT public.newsletter_is_quiet_hours('2026-12-23 22:59:59Z') OR public.newsletter_is_quiet_hours('2026-12-23 23:00:00Z') THEN
    RAISE EXCEPTION 'quiet hours boundary wrong';
  END IF;
END $$;

-- 이후 시험은 실제 시각과 무관하도록 이 트랜잭션 안에서만 야간 여부를 고정한다(롤백된다).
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
  PERFORM pg_temp.expect_error($q$SELECT public.newsletter_enqueue('k2', 'test', 's', 'h', 't', 'a@x', 5)$q$, 'invalid kind');
  PERFORM pg_temp.expect_error(format($q$SELECT public.newsletter_enqueue('k3', 'newsletter', %L, 'h', 't', 'a@x', 5)$q$, E'a\nb'), 'subject');
  PERFORM pg_temp.expect_error($q$SELECT public.newsletter_enqueue('k4', 'newsletter', 's', 'h', 't', 'a@x', NULL)$q$, 'invalid limit');
  IF (SELECT created_by FROM public.newsletter_campaigns WHERE campaign_key = 'k1') <> 'a@x' THEN RAISE EXCEPTION 'created_by must record the caller'; END IF;

  -- 야간: 요청은 거부, 가져가기는 테스트 외에는 비어 있다.
  CREATE OR REPLACE FUNCTION public.newsletter_is_quiet_hours(p_at timestamptz DEFAULT now())
  RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $f$ SELECT true $f$;
  PERFORM pg_temp.expect_error($q$SELECT public.newsletter_enqueue('k-night', 'newsletter', 's', 'h', 't', 'a@x', 5)$q$, 'newsletter_quiet_hours');
  SELECT count(*) INTO claimed FROM public.newsletter_claim_batch(10);
  IF claimed <> 0 THEN RAISE EXCEPTION 'quiet hours must not claim real campaigns, got %', claimed; END IF;
  c := public.newsletter_enqueue_test('U01@nl.test', 's', 'h', 't');
  SELECT count(*) INTO claimed FROM public.newsletter_claim_batch(10, c);
  IF claimed <> 1 THEN RAISE EXCEPTION 'test campaign must be claimable at night, got %', claimed; END IF;
  PERFORM pg_temp.expect_error($q$SELECT public.newsletter_enqueue_test('nobody@nl.test', 's', 'h', 't')$q$, 'newsletter_admin_user_not_found');

  -- 낮: 묶음 크기만큼만 가져간다. 재검사는 가져가려고 잡은 후보에만 한다.
  CREATE OR REPLACE FUNCTION public.newsletter_is_quiet_hours(p_at timestamptz DEFAULT now())
  RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $f$ SELECT false $f$;
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f003', 'subscribe', 'mail_link');
  SELECT count(*) INTO claimed FROM public.newsletter_claim_batch(1);
  IF claimed <> 1 THEN RAISE EXCEPTION 'batch limit must be respected, got %', claimed; END IF;
  IF (SELECT status FROM public.newsletter_deliveries d JOIN public.newsletter_campaigns k ON k.id = d.campaign_id
      WHERE k.campaign_key = 'k1' AND d.user_id = '00000000-0000-0000-0000-00000000f003') <> 'pending' THEN
    RAISE EXCEPTION 'non-candidate rows must not be touched by a claim';
  END IF;
  -- 대기 중에 응답한 사람은 후보가 되는 순간 보내지 않고 닫는다.
  SELECT count(*) INTO claimed FROM public.newsletter_claim_batch(1);
  IF claimed <> 0 THEN RAISE EXCEPTION 'user who consented while queued must not be claimed'; END IF;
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
    'public.newsletter_is_quiet_hours(timestamptz)',
    'public.newsletter_address_suppressed(text)',
    'public.newsletter_consent_reminder_interval()',
    'public.newsletter_cancel(text,boolean)'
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


-- ---------------------------------------------------------------------------
-- 주소 단위 거부, 차단, 같은 주소 합치기, 재검사, 재동의 간격, 취소
-- ---------------------------------------------------------------------------
CREATE FUNCTION pg_temp.mkuser(p_id text, p_email text) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v uuid := ('00000000-0000-0000-0000-00000000f0' || p_id)::uuid;
BEGIN
  INSERT INTO auth.users (id, instance_id, aud, role, email)
  VALUES (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'auth-' || p_id || '@dup.test');
  INSERT INTO public.users (id, email) VALUES (v, p_email);
  INSERT INTO public.user_board_permissions (user_id, board_id, permission) VALUES (v, 'nl-board', 'read');
  RETURN v;
END $$;

CREATE FUNCTION pg_temp.aud(p_kind text) RETURNS text[] LANGUAGE sql AS $$
  SELECT coalesce(array_agg(right(a.user_id::text, 2) ORDER BY a.user_id), '{}') FROM public.newsletter_audience(p_kind) a
  WHERE a.email LIKE '%@dup.test'
$$;

CREATE FUNCTION pg_temp.dstatus(p_key text, p_id text) RETURNS text LANGUAGE sql AS $$
  SELECT d.status FROM public.newsletter_deliveries d JOIN public.newsletter_campaigns k ON k.id = d.campaign_id
  WHERE k.campaign_key = p_key AND d.user_id = ('00000000-0000-0000-0000-00000000f0' || p_id)::uuid
$$;

DO $$
DECLARE
  claimed int;
  r jsonb;
  c uuid;
BEGIN
  -- 1 같은 주소(대소문자, 공백만 다름)의 다른 계정이 수신 거부했다면 행이 없는 계정도 재동의 요청 대상이 아니다.
  PERFORM pg_temp.mkuser('a1', 'Foo@dup.test');
  PERFORM pg_temp.mkuser('a2', ' foo@DUP.test ');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f0a1', 'subscribe', 'settings');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f0a1', 'unsubscribe', 'settings');
  IF pg_temp.aud('consent_request') <> '{}' THEN
    RAISE EXCEPTION 'address unsubscribed by another account must be excluded: %', pg_temp.aud('consent_request');
  END IF;
  PERFORM public.newsletter_enqueue('k-dup', 'consent_request', 's', '<p>h</p>', 't', 'a@x', 100);
  IF (SELECT count(*) FROM public.newsletter_deliveries WHERE email ILIKE '%foo@dup.test%') <> 0 THEN
    RAISE EXCEPTION 'unsubscribed address must not be queued';
  END IF;

  -- 2 같은 주소의 두 계정이 모두 구독 중이어도 한 건으로 합친다.
  PERFORM pg_temp.mkuser('b1', 'twin@dup.test');
  PERFORM pg_temp.mkuser('b2', 'Twin@dup.test');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f0b1', 'subscribe', 'settings');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f0b2', 'subscribe', 'settings');
  IF array_length(pg_temp.aud('newsletter'), 1) <> 1 THEN
    RAISE EXCEPTION 'same address must be one audience row: %', pg_temp.aud('newsletter');
  END IF;

  -- 3 대기 중에 같은 주소의 다른 계정이 수신 거부하면 가져가기 직전에 걸러진다.
  PERFORM public.newsletter_enqueue('k-nl', 'newsletter', 's', '<p>h</p>', 't', 'a@x', 100);
  IF (SELECT count(*) FROM public.newsletter_deliveries d JOIN public.newsletter_campaigns k ON k.id = d.campaign_id
      WHERE k.campaign_key = 'k-nl' AND d.email ILIKE 'twin@dup.test') <> 1 THEN
    RAISE EXCEPTION 'one delivery per address expected';
  END IF;
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f0b2', 'unsubscribe', 'settings');
  SELECT count(*) INTO claimed FROM public.newsletter_claim_batch(50);
  IF (SELECT count(*) FROM public.newsletter_deliveries d JOIN public.newsletter_campaigns k ON k.id = d.campaign_id
                      WHERE k.campaign_key = 'k-nl' AND d.email ILIKE 'twin@dup.test' AND d.status = 'skipped') <> 1 THEN
    RAISE EXCEPTION 'address unsubscribed while queued must be skipped at claim';
  END IF;

  -- 4 대기 중에 주소가 차단되면 걸러진다. 대기 중에 본인이 수신 거부해도 걸러진다.
  PERFORM pg_temp.mkuser('d1', 'blk@dup.test');
  PERFORM pg_temp.mkuser('e1', 'self@dup.test');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f0d1', 'subscribe', 'settings');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f0e1', 'subscribe', 'settings');
  PERFORM public.newsletter_enqueue('k-nl2', 'newsletter', 's2', '<p>h</p>', 't', 'a@x', 100);
  PERFORM public.newsletter_block_addresses('t-blk', 'email.bounced', ARRAY['BLK@dup.test'], 'bounce');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f0e1', 'unsubscribe', 'settings');
  SELECT count(*) INTO claimed FROM public.newsletter_claim_batch(50);
  IF pg_temp.dstatus('k-nl2', 'd1') <> 'skipped' OR pg_temp.dstatus('k-nl2', 'e1') <> 'skipped' THEN
    RAISE EXCEPTION 'blocked / unsubscribed while queued must be skipped: %, %', pg_temp.dstatus('k-nl2', 'd1'), pg_temp.dstatus('k-nl2', 'e1');
  END IF;

  -- 5 멈춘 sending 을 다시 가져갈 때도 재검사한다.
  PERFORM pg_temp.mkuser('f1', 'stale@dup.test');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f0f1', 'subscribe', 'settings');
  PERFORM public.newsletter_enqueue('k-nl3', 'newsletter', 's3', '<p>h</p>', 't', 'a@x', 100);
  SELECT count(*) INTO claimed FROM public.newsletter_claim_batch(50);
  IF pg_temp.dstatus('k-nl3', 'f1') <> 'sending' THEN RAISE EXCEPTION 'f1 must be claimed first'; END IF;
  UPDATE public.newsletter_deliveries SET claimed_at = now() - interval '11 minutes'
  WHERE user_id = '00000000-0000-0000-0000-00000000f0f1';
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f0f1', 'unsubscribe', 'settings');
  SELECT count(*) INTO claimed FROM public.newsletter_claim_batch(50);
  IF pg_temp.dstatus('k-nl3', 'f1') <> 'skipped' THEN
    RAISE EXCEPTION 'stale sending must be rechecked, status %', pg_temp.dstatus('k-nl3', 'f1');
  END IF;

  -- 6 동의한 뒤 users.email 이 바뀌면 동의하지 않은 새 주소로는 보내지 않는다.
  PERFORM pg_temp.mkuser('11', 'old@dup.test');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f011'::text::uuid, 'subscribe', 'settings');
END $$;

DO $$
DECLARE
  claimed int;
  r jsonb;
  c uuid;
BEGIN
  UPDATE public.users SET email = 'new@dup.test' WHERE id = '00000000-0000-0000-0000-00000000f011';
  IF '11' = ANY (pg_temp.aud('newsletter')) THEN RAISE EXCEPTION 'changed address must leave the newsletter audience'; END IF;

  -- 2b 구독 중인 계정이 있어도 같은 주소의 다른 계정이 수신 거부했거나 차단됐으면 뉴스레터 대상이 아니다.
  PERFORM pg_temp.mkuser('c1', 'shared@dup.test');
  PERFORM pg_temp.mkuser('c2', 'Shared@dup.test');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f0c1', 'subscribe', 'settings');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f0c2', 'subscribe', 'settings');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f0c2', 'unsubscribe', 'settings');
  IF pg_temp.aud('newsletter') && ARRAY['c1', 'c2'] THEN
    RAISE EXCEPTION 'address unsubscribed by another account must leave the newsletter audience: %', pg_temp.aud('newsletter');
  END IF;

  -- 6b 대기 중에 구독 행이 사라지면(동의 기록 없음) 가져가기 직전에 걸러진다.
  PERFORM pg_temp.mkuser('a9', 'gone@dup.test');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f0a9', 'subscribe', 'settings');
  PERFORM public.newsletter_enqueue('k-nl4', 'newsletter', 's4', '<p>h</p>', 't', 'a@x', 100);
  DELETE FROM public.newsletter_subscriptions WHERE user_id = '00000000-0000-0000-0000-00000000f0a9';
  SELECT count(*) INTO claimed FROM public.newsletter_claim_batch(50);
  IF pg_temp.dstatus('k-nl4', 'a9') <> 'skipped' THEN
    RAISE EXCEPTION 'queued user without a subscribed row must be skipped at claim, status %', pg_temp.dstatus('k-nl4', 'a9');
  END IF;
  DELETE FROM public.user_board_permissions WHERE user_id = '00000000-0000-0000-0000-00000000f0a9';

  -- 7 재동의 요청: 같은 주소의 두 계정은 한 건, 대기 중 건이 있으면 제외, 상기는 7일 뒤, 최대 두 번.
  PERFORM pg_temp.mkuser('21', 'ask@dup.test');
  PERFORM pg_temp.mkuser('22', 'ask@DUP.test');
  IF array_length(pg_temp.aud('consent_request'), 1) <> 1 THEN RAISE EXCEPTION 'same address once: %', pg_temp.aud('consent_request'); END IF;
  r := public.newsletter_enqueue('kc1', 'consent_request', 's', '<p>c1</p>', 't', 'a@x', 100);
  IF (r->>'queued')::int <> 1 THEN RAISE EXCEPTION 'one delivery per address: %', r; END IF;
  IF pg_temp.aud('consent_request') <> '{}' THEN RAISE EXCEPTION 'pending request must exclude: %', pg_temp.aud('consent_request'); END IF;
  UPDATE public.newsletter_deliveries SET status = 'sent', sent_at = now()
  WHERE campaign_id = (r->>'campaign_id')::uuid;
  IF pg_temp.aud('consent_request') <> '{}' THEN RAISE EXCEPTION 'reminder must wait the interval'; END IF;
  UPDATE public.newsletter_deliveries SET sent_at = now() - interval '8 days' WHERE campaign_id = (r->>'campaign_id')::uuid;
  IF array_length(pg_temp.aud('consent_request'), 1) <> 1 THEN RAISE EXCEPTION 'reminder allowed after the interval'; END IF;
  r := public.newsletter_enqueue('kc2', 'consent_request', 's', '<p>c2</p>', 't', 'a@x', 100);
  UPDATE public.newsletter_deliveries SET status = 'sent', sent_at = now() - interval '8 days'
  WHERE campaign_id = (r->>'campaign_id')::uuid;
  IF pg_temp.aud('consent_request') <> '{}' THEN RAISE EXCEPTION 'max two requests'; END IF;

  -- 8 취소: 미리보기는 바꾸지 않고, 적용하면 pending 만 canceled. 보낸 건은 그대로. 야간에도 된다. 취소된 캠페인에는 더하지 않는다.
  PERFORM pg_temp.mkuser('31', 'c1@dup.test');
  PERFORM pg_temp.mkuser('32', 'c2@dup.test');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f031', 'subscribe', 'settings');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f032', 'subscribe', 'settings');
  r := public.newsletter_enqueue('k-cancel', 'newsletter', 's4', '<p>h</p>', 't', 'a@x', 100);
  UPDATE public.newsletter_deliveries SET status = 'sent', sent_at = now()
  WHERE campaign_id = (r->>'campaign_id')::uuid AND user_id = '00000000-0000-0000-0000-00000000f031';
  CREATE OR REPLACE FUNCTION public.newsletter_is_quiet_hours(p_at timestamptz DEFAULT now())
  RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $f$ SELECT true $f$;
  r := public.newsletter_cancel('k-cancel', false);
  IF (r->>'pending')::int < 1 OR pg_temp.dstatus('k-cancel', '32') <> 'pending' THEN RAISE EXCEPTION 'cancel preview must not change: %', r; END IF;
  r := public.newsletter_cancel('k-cancel', true);
  IF pg_temp.dstatus('k-cancel', '32') <> 'canceled' OR pg_temp.dstatus('k-cancel', '31') <> 'sent' THEN
    RAISE EXCEPTION 'cancel must only touch pending';
  END IF;
  CREATE OR REPLACE FUNCTION public.newsletter_is_quiet_hours(p_at timestamptz DEFAULT now())
  RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $f$ SELECT false $f$;
  PERFORM pg_temp.expect_error($q$SELECT public.newsletter_enqueue('k-cancel', 'newsletter', 's4', '<p>h</p>', 't', 'a@x', 100)$q$, 'newsletter_campaign_canceled');
  SELECT count(*) INTO claimed FROM public.newsletter_claim_batch(50, (SELECT id FROM public.newsletter_campaigns WHERE campaign_key = 'k-cancel'));
  IF claimed <> 0 THEN RAISE EXCEPTION 'canceled must not be claimed'; END IF;
  PERFORM pg_temp.expect_error($q$SELECT public.newsletter_cancel('nope', true)$q$, 'newsletter_campaign_not_found');

  -- 9 취소한 캠페인의 멈춘 sending 건은 취소 뒤에 다시 가져가지 않는다.
  PERFORM pg_temp.mkuser('33', 'c3@dup.test');
  PERFORM public.newsletter_apply('00000000-0000-0000-0000-00000000f033', 'subscribe', 'settings');
  PERFORM public.newsletter_enqueue('k-cancel2', 'newsletter', 's5', '<p>h</p>', 't', 'a@x', 100);
  UPDATE public.newsletter_deliveries SET status = 'sending', claimed_at = now() - interval '11 minutes', attempts = 1
  WHERE user_id = '00000000-0000-0000-0000-00000000f033'
    AND campaign_id = (SELECT id FROM public.newsletter_campaigns WHERE campaign_key = 'k-cancel2');
  PERFORM public.newsletter_cancel('k-cancel2', true);
  SELECT count(*) INTO claimed FROM public.newsletter_claim_batch(50, (SELECT id FROM public.newsletter_campaigns WHERE campaign_key = 'k-cancel2'));
  IF claimed <> 0 OR pg_temp.dstatus('k-cancel2', '33') <> 'sending' THEN
    RAISE EXCEPTION 'stale sending of a canceled campaign must not be reclaimed (claimed %, status %)', claimed, pg_temp.dstatus('k-cancel2', '33');
  END IF;

  -- 10 취소 뒤 새 키로 같은 제목, 본문을 부르면 이미 sent 인 주소는 빠지고 취소됐던 사람은 다시 들어간다. 다른 본문이면 모두 대상이다.
  PERFORM public.newsletter_enqueue('k-cancel-again', 'newsletter', 's4', '<p>h</p>', 't', 'a@x', 100);
  IF pg_temp.dstatus('k-cancel-again', '31') IS NOT NULL THEN RAISE EXCEPTION 'already sent address must be excluded on a re-run'; END IF;
  IF pg_temp.dstatus('k-cancel-again', '32') IS NULL THEN RAISE EXCEPTION 'canceled person must be included on a re-run'; END IF;
  PERFORM public.newsletter_enqueue('k-cancel-other', 'newsletter', 's4', '<p>other</p>', 't', 'a@x', 100);
  IF pg_temp.dstatus('k-cancel-other', '31') IS NULL THEN RAISE EXCEPTION 'different body must include everyone'; END IF;

  -- 11 재동의 요청의 대기, 간격, 횟수는 주소 단위다. 같은 주소의 다른 계정과 영구 실패(failed)도 센다.
  PERFORM pg_temp.mkuser('41', 'Addr2@dup.test');
  PERFORM pg_temp.mkuser('42', 'addr2@dup.test');
  IF NOT (pg_temp.aud('consent_request') && ARRAY['41', '42']) THEN
    RAISE EXCEPTION 'address must be in the consent audience first';
  END IF;
  r := public.newsletter_enqueue('kc-a1', 'consent_request', 's', '<p>a1</p>', 't', 'a@x', 100);
  IF pg_temp.aud('consent_request') && ARRAY['41', '42'] THEN RAISE EXCEPTION 'pending request on the address must exclude both accounts'; END IF;
  UPDATE public.newsletter_deliveries SET status = 'sent', sent_at = now() - interval '1 day' WHERE campaign_id = (r->>'campaign_id')::uuid AND email ILIKE 'addr2@dup.test';
  IF pg_temp.aud('consent_request') && ARRAY['41', '42'] THEN RAISE EXCEPTION 'reminder interval must apply per address'; END IF;
  UPDATE public.newsletter_deliveries SET status = 'failed', sent_at = NULL, created_at = now() - interval '1 day' WHERE campaign_id = (r->>'campaign_id')::uuid AND email ILIKE 'addr2@dup.test';
  IF pg_temp.aud('consent_request') && ARRAY['41', '42'] THEN RAISE EXCEPTION 'a failed request must count for the interval'; END IF;
  UPDATE public.newsletter_deliveries SET created_at = now() - interval '8 days' WHERE campaign_id = (r->>'campaign_id')::uuid AND email ILIKE 'addr2@dup.test';
  IF NOT (pg_temp.aud('consent_request') && ARRAY['41', '42']) THEN RAISE EXCEPTION 'a failed request older than the interval allows a reminder'; END IF;
  r := public.newsletter_enqueue('kc-a2', 'consent_request', 's', '<p>a2</p>', 't', 'a@x', 100);
  UPDATE public.newsletter_deliveries SET status = 'sent', sent_at = now() - interval '8 days' WHERE campaign_id = (r->>'campaign_id')::uuid AND email ILIKE 'addr2@dup.test';
  IF pg_temp.aud('consent_request') && ARRAY['41', '42'] THEN RAISE EXCEPTION 'max two requests per address (failed counts)'; END IF;
END $$;

ROLLBACK;
SELECT 'newsletter_sending: all assertions passed' AS result;
