-- 20261230000000_promote_popular_posts.sql 되돌리기. supabase/migrations에 두지 않는다(자동 적용 방지).
-- 수동으로 한 번 실행한다. 이미 올라간 글의 visibility 는 되돌리지 않는다.
-- post_promoted 알림 행이 있으면 새 CHECK 가 실패하므로 먼저 지운다.
--   delete from supabase_migrations.schema_migrations where version = '20261230000000';
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  PERFORM cron.unschedule('promote-popular-posts');
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'unschedule skipped: %', SQLERRM;
END;
$$;

DROP FUNCTION IF EXISTS public.promote_popular_posts();
DELETE FROM public.notifications WHERE type = 'post_promoted';
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'comment_on_post','reply_on_comment','reply_on_post','reaction_on_comment',
  'reaction_on_reply','like_on_post','mention_on_comment','mention_on_reply'
));
ALTER TABLE public.posts DROP COLUMN IF EXISTS promoted_at;
COMMIT;
