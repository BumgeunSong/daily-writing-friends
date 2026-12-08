-- Regression test for 매글푸들 공지 글: 판별 함수, CHECK 제약, 알림 차단, 로그인 차단.
-- Runs inside a transaction and rolls back.
--
--   docker exec -i supabase_db_<project> psql -U postgres -v ON_ERROR_STOP=1 \
--     < supabase/tests/maegeul_poodle_notice.sql
--
-- Any failed assertion raises and aborts the script with a non-zero exit code.

BEGIN;

SET LOCAL session_replication_role = replica;

INSERT INTO auth.users (id, instance_id, aud, role, email) VALUES
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'member@test.local');
INSERT INTO public.users (id) VALUES ('00000000-0000-0000-0000-0000000000a1');
INSERT INTO public.boards (id, title) VALUES ('t-board', 't');

CREATE FUNCTION pg_temp.insert_notice(p_id TEXT, p_author UUID, p_badge TEXT, p_label TEXT, p_url TEXT)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.posts (id, board_id, author_id, author_name, title, content, notice_badge, notice_cta_label, notice_cta_url)
  VALUES (p_id, 't-board', p_author, 'x', 't', '<p>c</p>', p_badge, p_label, p_url);
END $$;

CREATE FUNCTION pg_temp.expect_rejected(p_sql TEXT, p_what TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN check_violation THEN
    RETURN;
  END;
  RAISE EXCEPTION 'expected rejection but accepted: %', p_what;
END $$;

DO $$
DECLARE
  poodle CONSTANT UUID := '00000000-0000-4000-8000-00000000d001';
  member CONSTANT UUID := '00000000-0000-0000-0000-0000000000a1';
BEGIN
  -- 판별
  ASSERT public.is_maegeul_poodle(poodle), 'poodle id must match';
  ASSERT NOT public.is_maegeul_poodle(member), 'member must not match';
  ASSERT EXISTS (SELECT 1 FROM public.users WHERE id = poodle AND nickname = '매글푸들'), 'poodle user row exists';

  -- 로그인 차단: 비밀번호 없음, 영구 ban, identity 없음
  ASSERT EXISTS (SELECT 1 FROM auth.users WHERE id = poodle AND encrypted_password = '' AND banned_until > now() + interval '100 years' AND email IS NULL AND email_change_token_new = ''), 'poodle auth row is login-blocked';
  ASSERT NOT EXISTS (SELECT 1 FROM auth.identities WHERE user_id = poodle), 'poodle has no identities';

  -- 허용
  PERFORM pg_temp.insert_notice('ok-internal', poodle, '공지', '지원하기', '/support');
  PERFORM pg_temp.insert_notice('ok-https', poodle, NULL, '신청', 'https://example.com/a?b=1');
  PERFORM pg_temp.insert_notice('ok-none', poodle, NULL, NULL, NULL);
  PERFORM pg_temp.insert_notice('ok-20', poodle, '12345678901234567890', NULL, NULL);

  -- 거부: 위험한 scheme과 형태
  PERFORM pg_temp.expect_rejected('SELECT pg_temp.insert_notice(''r1'', ''' || poodle || ''', NULL, ''a'', ''javascript:alert(1)'')', 'javascript:');
  PERFORM pg_temp.expect_rejected('SELECT pg_temp.insert_notice(''r2'', ''' || poodle || ''', NULL, ''a'', ''data:text/html,x'')', 'data:');
  PERFORM pg_temp.expect_rejected('SELECT pg_temp.insert_notice(''r3'', ''' || poodle || ''', NULL, ''a'', ''//evil.com'')', 'protocol-relative');
  PERFORM pg_temp.expect_rejected('SELECT pg_temp.insert_notice(''r4'', ''' || poodle || ''', NULL, ''a'', ''http://example.com'')', 'http');
  PERFORM pg_temp.expect_rejected('SELECT pg_temp.insert_notice(''r5'', ''' || poodle || ''', NULL, ''a'', ''/a b'')', 'whitespace');
  PERFORM pg_temp.expect_rejected('SELECT pg_temp.insert_notice(''r6'', ''' || poodle || ''', NULL, ''a'', ''/\evil'')', 'backslash');
  -- 거부: 길이, 짝, 작성자
  PERFORM pg_temp.expect_rejected('SELECT pg_temp.insert_notice(''r7'', ''' || poodle || ''', ''123456789012345678901'', NULL, NULL)', 'badge 21 chars');
  PERFORM pg_temp.expect_rejected('SELECT pg_temp.insert_notice(''r8'', ''' || poodle || ''', NULL, ''123456789012345678901'', ''/x'')', 'label 21 chars');
  PERFORM pg_temp.expect_rejected('SELECT pg_temp.insert_notice(''r9'', ''' || poodle || ''', NULL, ''a'', NULL)', 'label without url');
  PERFORM pg_temp.expect_rejected('SELECT pg_temp.insert_notice(''r10'', ''' || poodle || ''', ''  '', NULL, NULL)', 'blank badge');
  PERFORM pg_temp.expect_rejected('SELECT pg_temp.insert_notice(''r11'', ''' || member || ''', ''공지'', NULL, NULL)', 'notice fields on a member post');

  -- 알림 차단: 행위자 또는 수신자가 매글푸들이면 행이 만들어지지 않는다. 트리거가 켜져 있어야 한다.
END $$;

SET LOCAL session_replication_role = origin;

DO $$
DECLARE
  poodle CONSTANT UUID := '00000000-0000-4000-8000-00000000d001';
  member CONSTANT UUID := '00000000-0000-0000-0000-0000000000a1';
BEGIN
  INSERT INTO public.notifications (recipient_id, type, actor_id, board_id, post_id, message)
  VALUES (member, 'comment_on_post', poodle, 't-board', 'ok-none', 'from poodle');
  INSERT INTO public.notifications (recipient_id, type, actor_id, board_id, post_id, message)
  VALUES (poodle, 'comment_on_post', member, 't-board', 'ok-none', 'to poodle');
  ASSERT (SELECT count(*) FROM public.notifications WHERE post_id = 'ok-none') = 0, 'poodle notifications skipped';
  INSERT INTO public.notifications (recipient_id, type, actor_id, board_id, post_id, message)
  VALUES (member, 'comment_on_post', member, 't-board', 'ok-none', 'normal');
  ASSERT (SELECT count(*) FROM public.notifications WHERE post_id = 'ok-none') = 1, 'normal notification still created';
END $$;

ROLLBACK;
