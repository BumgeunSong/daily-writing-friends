-- Regression test for 매글푸들 이름 사칭 방지 트리거.
-- Runs inside a transaction and rolls back.
--
--   docker exec -i supabase_db_<project> psql -U postgres -v ON_ERROR_STOP=1 \
--     < supabase/tests/maegeul_poodle_name_impersonation.sql

BEGIN;

SET LOCAL session_replication_role = replica;

INSERT INTO auth.users (id, instance_id, aud, role, email) VALUES
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'member@test.local');
INSERT INTO public.users (id, nickname) VALUES ('00000000-0000-0000-0000-0000000000a1', '철수');
INSERT INTO public.boards (id, title) VALUES ('t-board', 't');

-- 트리거는 session_replication_role = replica에서 꺼지므로 켜고, 클라이언트 역할로 바꿔 검사한다.
SET LOCAL session_replication_role = origin;

CREATE FUNCTION pg_temp.expect_rejected(p_sql TEXT, p_what TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN check_violation THEN
    RETURN;
  END;
  RAISE EXCEPTION 'expected rejection but accepted: %', p_what;
END $$;
GRANT ALL ON FUNCTION pg_temp.expect_rejected(TEXT, TEXT) TO authenticated;

-- 이미 같은 이름을 가진 기존 행(트리거 이전에 만들어진 행)을 흉내 낸다.
ALTER TABLE public.users DISABLE TRIGGER trg_reject_maegeul_poodle_name;
INSERT INTO auth.users (id, instance_id, aud, role, email) VALUES
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'legacy@test.local');
INSERT INTO public.users (id, nickname) VALUES ('00000000-0000-0000-0000-0000000000b1', '매글푸들');
ALTER TABLE public.users ENABLE TRIGGER trg_reject_maegeul_poodle_name;

-- 1) 관리자(postgres, service role 상당)는 통과한다.
INSERT INTO public.posts (id, board_id, author_id, author_name, title, content)
VALUES ('p-poodle', 't-board', '00000000-0000-4000-8000-00000000d001', '매글푸들', 't', '<p>c</p>');
INSERT INTO public.posts (id, board_id, author_id, author_name, title, content)
VALUES ('p-admin', 't-board', '00000000-0000-0000-0000-0000000000a1', '매글푸들', 't', '<p>c</p>');
UPDATE public.users SET nickname = '매글푸들' WHERE id = '00000000-0000-0000-0000-0000000000a1';
UPDATE public.users SET nickname = '철수' WHERE id = '00000000-0000-0000-0000-0000000000a1';

INSERT INTO public.comments (id, post_id, user_id, user_name, content) VALUES ('c-seed', 'p-admin', '00000000-0000-0000-0000-0000000000a1', '철수', 'c');

-- 2) 클라이언트 역할(authenticated)로 전환해 검사한다. RLS가 행을 걸러내지 않도록 JWT sub를 맞춘다.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  member CONSTANT TEXT := '00000000-0000-0000-0000-0000000000a1';
  legacy CONSTANT TEXT := '00000000-0000-0000-0000-0000000000b1';
  name TEXT;
BEGIN
  -- 거부: 변형 표기까지
  FOREACH name IN ARRAY ARRAY[
    '매글푸들', ' 매글푸들 ', '매 글 푸 들',
    E'매글\u00a0푸들', E'매글\u200b푸들', E'매글\u200e푸들', E'매글\u200f푸들',
    E'\u1106\u1162\u1100\u1173\u11af\u1111\u116e\u1103\u1173\u11af',   -- NFD 자모
    E'매글\u00ad푸들', E'매\u034f글푸들', E'매글\u3164푸들', E'매글\uffa0푸들', E'매글\u115f푸들',
    E'\u202a매글푸들\u202c', E'\u2066매글푸들\u2069', E'매글\u180e푸들', E'매글푸들\ufe0f',
    E'\u1106\u3164\u1162글푸들'
  ] LOOP
    PERFORM pg_temp.expect_rejected(format('UPDATE public.users SET nickname = %L WHERE id = %L', name, member), 'nickname ' || name);
    PERFORM pg_temp.expect_rejected(format('UPDATE public.users SET real_name = %L WHERE id = %L', name, member), 'real_name ' || name);
    PERFORM pg_temp.expect_rejected(
      format('INSERT INTO public.posts (id, board_id, author_id, author_name, title, content) VALUES (''x-%s'', ''t-board'', %L, %L, ''t'', ''c'')', md5(name), member, name),
      'post author_name ' || name);
    PERFORM pg_temp.expect_rejected(
      format('INSERT INTO public.comments (id, post_id, user_id, user_name, content) VALUES (''c-%s'', ''p-admin'', %L, %L, ''c'')', md5(name), member, name),
      'comment user_name ' || name);
    PERFORM pg_temp.expect_rejected(
      format('INSERT INTO public.likes (id, post_id, user_id, user_name) VALUES (''l-%s'', ''p-admin'', %L, %L)', md5(name), member, name),
      'like user_name ' || name);
    PERFORM pg_temp.expect_rejected(
      format('INSERT INTO public.replies (id, comment_id, post_id, user_id, user_name, content) VALUES (''r-%s'', ''c-seed'', ''p-admin'', %L, %L, ''c'')', md5(name), member, name),
      'reply user_name ' || name);
    PERFORM pg_temp.expect_rejected(
      format('INSERT INTO public.reactions (id, user_id, reaction_type, user_name, comment_id) VALUES (''x-%s'', %L, ''like'', %L, ''c-seed'')', md5(name), member, name),
      'reaction user_name ' || name);
    -- INSERT 경로의 real_name, nickname도 막는다(가입 시 INSERT).
    PERFORM pg_temp.expect_rejected(
      format('INSERT INTO public.users (id, real_name) VALUES (%L, %L)', '00000000-0000-0000-0000-0000000000c1', name),
      'users INSERT real_name ' || name);
    PERFORM pg_temp.expect_rejected(
      format('INSERT INTO public.users (id, nickname) VALUES (%L, %L)', '00000000-0000-0000-0000-0000000000c1', name),
      'users INSERT nickname ' || name);
  END LOOP;
  PERFORM pg_temp.expect_rejected(format('UPDATE public.posts SET author_name = %L WHERE id = ''p-admin''', '매글푸들 '), 'post author_name update');

  -- 허용: 다른 글자가 붙은 이름, 일반 이름
  UPDATE public.users SET nickname = '매글푸들 팬' WHERE id = member::uuid;
  UPDATE public.users SET nickname = '매글푸들팬' WHERE id = member::uuid;
  UPDATE public.users SET nickname = '영희' WHERE id = member::uuid;

  -- 허용: 이름이 바뀌지 않는 UPDATE는 기존에 같은 이름을 가진 사용자도 막지 않는다.
  UPDATE public.users SET bio = '소개' WHERE id = legacy::uuid;
  UPDATE public.users SET nickname = '매글푸들' WHERE id = legacy::uuid;

  -- 오류 문구가 사용자에게 읽히는 한국어다.
  BEGIN
    UPDATE public.users SET nickname = '매글푸들' WHERE id = member::uuid;
    RAISE EXCEPTION 'expected rejection';
  EXCEPTION WHEN check_violation THEN
    ASSERT SQLERRM LIKE '%다른 이름을 입력해 주세요%', 'message is user-readable: ' || SQLERRM;
  END;
END $$;

RESET ROLE;

ROLLBACK;
