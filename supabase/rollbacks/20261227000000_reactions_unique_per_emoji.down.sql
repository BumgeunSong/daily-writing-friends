-- 20261227000000_reactions_unique_per_emoji.sql 되돌리기. supabase/migrations에 두지 않는다(자동 적용 방지).
-- 수동으로 한 번 실행한다: psql "$DB_URL" -v ON_ERROR_STOP=1 -f 이 파일
--
-- 이 스크립트는 아무 행도 지우지 않는다.
-- 옛 인덱스는 사용자당 대상 하나에 반응 하나만 허용한다. 한 대상에 이모지를 둘 이상 단 사용자가 있으면
-- 어느 반응을 남길지 스크립트가 정할 수 없으므로, 목록을 보여 주고 예외로 멈춘다(아무것도 바뀌지 않는다).
-- 멈췄다면 운영자가 목록을 보고 지울 반응을 직접 정해 지운 뒤 다시 실행한다.
--
-- 이 파일은 supabase_migrations.schema_migrations의 20261227000000 행을 지우지 않는다. 되돌린 뒤 같은
-- 마이그레이션을 다시 적용하려면 행을 지워야 한다:
--   delete from supabase_migrations.schema_migrations where version = '20261227000000';

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
  multi_emoji_targets text;
BEGIN
  SELECT string_agg(
           format('%s=%s user=%s emojis=%s', kind, target_id, user_id, emoji_count),
           E'\n' ORDER BY kind, target_id, user_id
         )
    INTO multi_emoji_targets
    FROM (
      SELECT 'comment' AS kind, comment_id AS target_id, user_id, count(*) AS emoji_count
        FROM reactions WHERE comment_id IS NOT NULL
        GROUP BY comment_id, user_id HAVING count(*) > 1
      UNION ALL
      SELECT 'reply', reply_id, user_id, count(*)
        FROM reactions WHERE reply_id IS NOT NULL
        GROUP BY reply_id, user_id HAVING count(*) > 1
    ) multi;

  IF multi_emoji_targets IS NOT NULL THEN
    RAISE EXCEPTION E'롤백 중단: 한 대상에 이모지를 둘 이상 단 사용자가 있다. 지울 반응을 직접 정한 뒤 다시 실행한다.\n%',
      multi_emoji_targets;
  END IF;
END $$;

CREATE UNIQUE INDEX idx_reactions_comment_user
  ON reactions (comment_id, user_id) WHERE comment_id IS NOT NULL;
CREATE UNIQUE INDEX idx_reactions_reply_user
  ON reactions (reply_id, user_id) WHERE reply_id IS NOT NULL;

DROP INDEX idx_reactions_comment_user_type;
DROP INDEX idx_reactions_reply_user_type;

COMMIT;
