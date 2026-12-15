-- 20261215000000_post_visibility_three_levels.sql 되돌리기. supabase/migrations에 두지 않는다(자동 적용 방지).
-- 수동으로 한 번 실행한다: psql "$DB_URL" -v ON_ERROR_STOP=1 -f 이 파일
--
-- 'members' 글은 'public'(= 같은 기수만)으로 좁혀서 돌린다. 되돌리면서 범위가 넓어지는 일은 없다.
-- 'board' -> 'public', 'private'은 그대로다.

-- 락 시간을 줄이려고 올리는 쪽과 같은 순서로 구간을 나눠 커밋한다(NOT VALID 제약, 락 없는 UPDATE, VALIDATE).
-- 모든 구간이 멱등이라 도중에 실패하면 다시 실행하면 된다.
--
-- 이 파일은 supabase_migrations.schema_migrations의 20261215000000 행을 지우지 않는다. 운영이나 로컬에서
-- 되돌린 뒤 같은 마이그레이션을 다시 적용하려면 행을 지워야 한다:
--   delete from supabase_migrations.schema_migrations where version = '20261215000000';

-- 구간 1: 과도기 제약. 옛 값과 새 값을 모두 허용하고, 호환 트리거는 걷는다.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TRIGGER IF EXISTS trg_normalize_legacy_post_visibility ON public.posts;
DROP FUNCTION IF EXISTS public.normalize_legacy_post_visibility();
ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_visibility_check;
ALTER TABLE public.posts
  ADD CONSTRAINT posts_visibility_check
  CHECK (visibility IN ('members', 'board', 'private', 'public')) NOT VALID;
ALTER TABLE public.posts ALTER COLUMN visibility SET DEFAULT 'public';

-- 값을 'public'으로 되돌리는 동안에도 같은 기수 멤버가 글을 읽을 수 있게, 정책과 posts_feed 마스킹을
-- 'public'과 'board' 모두 허용하는 모양으로 먼저 바꿔 둔다. 마지막 구간에서 옛 정책으로 복원한다.
DROP POLICY IF EXISTS "Posts are viewable by board members, and by their author" ON public.posts;
DROP POLICY IF EXISTS "Posts are viewable by author, board members, or all members" ON public.posts;
CREATE POLICY "Posts are viewable by author, board members, or all members"
  ON public.posts FOR SELECT USING (
    (SELECT auth.uid()) = author_id
    OR (visibility IN ('public', 'board') AND public.has_board_access(board_id))
    OR (visibility = 'members' AND (SELECT auth.uid()) IS NOT NULL)
  );

CREATE OR REPLACE VIEW public.posts_feed
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  p.id,
  p.board_id,
  p.author_id,
  p.author_name,
  p.title,
  CASE WHEN p.visibility IN ('public', 'board', 'members') OR auth.uid() = p.author_id
       THEN p.content ELSE NULL END AS content,
  CASE WHEN p.visibility IN ('public', 'board', 'members') OR auth.uid() = p.author_id
       THEN p.content_preview ELSE NULL END AS content_preview,
  CASE WHEN p.visibility IN ('public', 'board', 'members') OR auth.uid() = p.author_id
       THEN p.content_json ELSE NULL END AS content_json,
  CASE WHEN p.visibility IN ('public', 'board', 'members') OR auth.uid() = p.author_id
       THEN p.thumbnail_image_url ELSE NULL END AS thumbnail_image_url,
  p.visibility,
  p.count_of_comments,
  p.count_of_replies,
  p.count_of_likes,
  p.engagement_score,
  p.week_days_from_first_day,
  p.created_at,
  p.updated_at,
  p.content_length,
  b.first_day AS board_first_day,
  u.profile_photo_url AS author_profile_photo_url,
  public.is_maegeul_poodle(p.author_id) AS is_notice,
  p.notice_pinned_at,
  p.notice_badge,
  p.notice_cta_label,
  p.notice_cta_url
FROM public.posts p
LEFT JOIN public.boards b ON b.id = p.board_id
LEFT JOIN public.users u ON u.id = p.author_id
WHERE auth.uid() = p.author_id
   OR public.has_board_access(p.board_id);

GRANT SELECT ON public.posts_feed TO anon, authenticated;

COMMIT;

-- 구간 2: 값 이전 (테이블 락 없음)
UPDATE public.posts SET visibility = 'public' WHERE visibility IN ('board', 'members');

-- 구간 3, 4: 옛 제약
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_visibility_check;
ALTER TABLE public.posts
  ADD CONSTRAINT posts_visibility_check CHECK (visibility IN ('public', 'private')) NOT VALID;
COMMIT;
ALTER TABLE public.posts VALIDATE CONSTRAINT posts_visibility_check;

BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TRIGGER IF EXISTS trg_reject_comment_reparenting ON public.comments;
DROP TRIGGER IF EXISTS trg_reject_reply_reparenting ON public.replies;
DROP FUNCTION IF EXISTS public.reject_comment_reparenting();
DROP FUNCTION IF EXISTS public.reject_reply_reparenting();

ALTER TABLE public.drafts DROP CONSTRAINT IF EXISTS drafts_visibility_check;
ALTER TABLE public.drafts DROP COLUMN IF EXISTS visibility;

-- 읽기 정책을 20260823/20261020 상태로 복원한다.
DROP POLICY IF EXISTS "Posts are viewable by author, board members, or all members" ON public.posts;
DROP POLICY IF EXISTS "Posts are viewable by board members, and by their author" ON public.posts;
CREATE POLICY "Posts are viewable by board members, and by their author"
  ON public.posts FOR SELECT USING (
    (SELECT auth.uid()) = author_id
    OR (visibility = 'public' AND public.has_board_access(board_id))
  );

DROP POLICY IF EXISTS "Comments are viewable by whoever can view the post discussion" ON public.comments;
DROP POLICY IF EXISTS "Comments are viewable by board members and the post author" ON public.comments;
CREATE POLICY "Comments are viewable by board members and the post author"
  ON public.comments FOR SELECT USING (public.can_interact_with_post(post_id));

DROP POLICY IF EXISTS "Replies are viewable by whoever can view the post discussion" ON public.replies;
DROP POLICY IF EXISTS "Replies are viewable by board members and the post author" ON public.replies;
CREATE POLICY "Replies are viewable by board members and the post author"
  ON public.replies FOR SELECT USING (public.can_interact_with_post(post_id));

DROP POLICY IF EXISTS "Likes are viewable by whoever can view the post discussion" ON public.likes;
DROP POLICY IF EXISTS "Likes are viewable by board members and the post author" ON public.likes;
CREATE POLICY "Likes are viewable by board members and the post author"
  ON public.likes FOR SELECT USING (public.can_interact_with_post(post_id));

DROP POLICY IF EXISTS "Reactions are viewable by whoever can view the post discussion" ON public.reactions;
DROP POLICY IF EXISTS "Reactions are viewable by board members and the post author" ON public.reactions;
CREATE POLICY "Reactions are viewable by board members and the post author"
  ON public.reactions FOR SELECT USING (
    public.can_interact_with_reaction_target(comment_id, reply_id)
  );

DROP FUNCTION IF EXISTS public.can_view_reaction_discussion(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.can_view_post_discussion(TEXT);

CREATE OR REPLACE FUNCTION public.can_read_post(p_post_id TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.posts p
    WHERE p.id = p_post_id
      AND (
        (SELECT auth.uid()) = p.author_id
        OR (p.visibility = 'public' AND public.has_board_access(p.board_id))
      )
  );
$$;

DROP VIEW IF EXISTS public.posts_detail;

CREATE OR REPLACE VIEW public.posts_feed
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  p.id,
  p.board_id,
  p.author_id,
  p.author_name,
  p.title,
  CASE WHEN p.visibility = 'public' OR auth.uid() = p.author_id
       THEN p.content ELSE NULL END AS content,
  CASE WHEN p.visibility = 'public' OR auth.uid() = p.author_id
       THEN p.content_preview ELSE NULL END AS content_preview,
  CASE WHEN p.visibility = 'public' OR auth.uid() = p.author_id
       THEN p.content_json ELSE NULL END AS content_json,
  CASE WHEN p.visibility = 'public' OR auth.uid() = p.author_id
       THEN p.thumbnail_image_url ELSE NULL END AS thumbnail_image_url,
  p.visibility,
  p.count_of_comments,
  p.count_of_replies,
  p.count_of_likes,
  p.engagement_score,
  p.week_days_from_first_day,
  p.created_at,
  p.updated_at,
  p.content_length,
  b.first_day AS board_first_day,
  u.profile_photo_url AS author_profile_photo_url,
  public.is_maegeul_poodle(p.author_id) AS is_notice,
  p.notice_pinned_at,
  p.notice_badge,
  p.notice_cta_label,
  p.notice_cta_url
FROM public.posts p
LEFT JOIN public.boards b ON b.id = p.board_id
LEFT JOIN public.users u ON u.id = p.author_id
WHERE auth.uid() = p.author_id
   OR public.has_board_access(p.board_id);

GRANT SELECT ON public.posts_feed TO anon, authenticated;

CREATE OR REPLACE FUNCTION notify_on_public_post() RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NEW.visibility = 'public' AND NOT public.is_maegeul_poodle(NEW.author_id) THEN
    PERFORM net.http_post(
      url := get_app_config('edge_function_url') || '/generate-personalized-question',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || get_app_config('service_role_key')
      ),
      body := jsonb_build_object('post_id', NEW.id)
    );
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'notify_on_public_post failed for post %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION notify_on_public_post() FROM PUBLIC, anon, authenticated;

COMMIT;
