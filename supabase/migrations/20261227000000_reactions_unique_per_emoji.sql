-- 한 사용자가 같은 댓글/답글에 서로 다른 이모지로 반응할 수 있게 한다. 같은 이모지는 여전히 한 번만 단다.
--
-- 유일성 키를 (대상, user_id)에서 (대상, user_id, reaction_type)으로 넓힌다.
-- 옛 키가 이미 유일하므로 더 넓은 키는 기존 행이 위반할 수 없다. 데이터 이동도 없다.
-- 새 인덱스를 먼저 만든 뒤 옛 인덱스를 지운다. 한 트랜잭션이라 유일성이 비는 순간이 없다.
-- 옛 클라이언트는 삽입 전에 이모지별로 조회하므로, 더 느슨해진 인덱스에서도 그대로 동작한다.
--
-- 롤백: supabase/rollbacks/20261227000000_reactions_unique_per_emoji.down.sql
-- 사용자가 한 대상에 이모지를 여럿 달았다면 롤백은 지우지 않고 거절한다.

SET lock_timeout = '5s';

CREATE UNIQUE INDEX idx_reactions_comment_user_type
  ON reactions (comment_id, user_id, reaction_type) WHERE comment_id IS NOT NULL;
CREATE UNIQUE INDEX idx_reactions_reply_user_type
  ON reactions (reply_id, user_id, reaction_type) WHERE reply_id IS NOT NULL;

DROP INDEX idx_reactions_comment_user;
DROP INDEX idx_reactions_reply_user;

RESET lock_timeout;
