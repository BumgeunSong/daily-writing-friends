-- 한 사용자가 같은 댓글/답글에 서로 다른 이모지로 반응할 수 있고, 같은 이모지는 두 번 못 단다.
-- 유일성 키는 (comment_id | reply_id, user_id, reaction_type)다. 트랜잭션 안에서 돌고 롤백한다.
--
--   docker exec -i supabase_db_<project> psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
--     < tests/e2e/sql/reactions-multiple-emojis.test.sql
--
-- 단언이 하나라도 틀리면 예외로 끝나고 종료 코드가 0이 아니다.

BEGIN;

-- FK와 알림 트리거(net.http_post)를 건너뛴다. 유일성 인덱스만 본다.
SET LOCAL session_replication_role = replica;

CREATE FUNCTION pg_temp.assert_that(label text, cond boolean) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF;
  RAISE NOTICE 'ok: %', label;
END $$;

CREATE FUNCTION pg_temp.react(target_column text, target_id text, uid text, emoji text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format(
    'INSERT INTO public.reactions (id, %I, user_id, user_name, reaction_type) VALUES ($1, $2, $3::uuid, ''u'', $4)',
    target_column
  ) USING gen_random_uuid()::text, target_id, uid, emoji;
END $$;

-- 같은 이모지를 다시 달면 유일성 위반으로 거절되는지 본다.
CREATE FUNCTION pg_temp.rejects_duplicate(target_column text, target_id text, uid text, emoji text) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.react(target_column, target_id, uid, emoji);
  RETURN false;
EXCEPTION WHEN unique_violation THEN
  RETURN true;
END $$;

DO $$
DECLARE
  alice text := '00000000-0000-0000-0000-0000000000a1';
  bob   text := '00000000-0000-0000-0000-0000000000b1';
BEGIN
  -- 댓글
  PERFORM pg_temp.react('comment_id', 'c1', alice, '😀');
  PERFORM pg_temp.react('comment_id', 'c1', alice, '❤️');
  PERFORM pg_temp.assert_that('한 사용자가 같은 댓글에 서로 다른 이모지 둘을 달 수 있다',
    (SELECT count(*) FROM public.reactions WHERE comment_id = 'c1' AND user_id = alice::uuid) = 2);
  PERFORM pg_temp.assert_that('같은 사용자가 같은 댓글에 같은 이모지를 두 번 달 수 없다',
    pg_temp.rejects_duplicate('comment_id', 'c1', alice, '😀'));
  PERFORM pg_temp.react('comment_id', 'c1', bob, '😀');
  PERFORM pg_temp.assert_that('다른 사용자는 같은 댓글에 같은 이모지를 달 수 있다',
    (SELECT count(*) FROM public.reactions WHERE comment_id = 'c1' AND reaction_type = '😀') = 2);

  -- 답글
  PERFORM pg_temp.react('reply_id', 'r1', alice, '😀');
  PERFORM pg_temp.react('reply_id', 'r1', alice, '❤️');
  PERFORM pg_temp.assert_that('한 사용자가 같은 답글에 서로 다른 이모지 둘을 달 수 있다',
    (SELECT count(*) FROM public.reactions WHERE reply_id = 'r1' AND user_id = alice::uuid) = 2);
  PERFORM pg_temp.assert_that('같은 사용자가 같은 답글에 같은 이모지를 두 번 달 수 없다',
    pg_temp.rejects_duplicate('reply_id', 'r1', alice, '❤️'));
  PERFORM pg_temp.react('reply_id', 'r1', bob, '❤️');
  PERFORM pg_temp.assert_that('다른 사용자는 같은 답글에 같은 이모지를 달 수 있다',
    (SELECT count(*) FROM public.reactions WHERE reply_id = 'r1' AND reaction_type = '❤️') = 2);
END $$;

ROLLBACK;
