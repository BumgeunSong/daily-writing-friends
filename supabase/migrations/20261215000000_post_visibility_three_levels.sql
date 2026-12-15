-- 글 공개 범위를 세 단계로 늘린다.
--
--   members  모든 회원     로그인한 모든 회원이 읽는다. 댓글, 답글, 좋아요는 게시판 멤버만 쓴다. (신규)
--   board    같은 기수만   그 게시판 권한이 있는 회원이 읽는다. 기본값. 기존 'public'과 같다.
--   private  나만          본인만 본문을 읽는다. 기존 'private'과 같다.
--
-- 기존 글은 이름만 옮긴다(public -> board). 소급해서 범위를 넓히지 않는다.
-- 되돌리는 스크립트: supabase/rollbacks/20261215000000_post_visibility_three_levels.down.sql
--
-- "읽기"와 "쓰기"를 서로 다른 규칙으로 둔다.
--   읽기: 글 본문과 그 글의 댓글/답글/좋아요/반응. 'members' 글은 로그인한 누구나 읽는다.
--   쓰기: 댓글/답글/좋아요/반응 INSERT. 기존 can_interact_with_post() 그대로, 게시판 멤버 또는 작성자만.
-- posts_feed(피드와 목록)는 손대지 않는다. 다른 게시판 회원의 피드에 'members' 글이 섞이면 안 되기
-- 때문이다. 직접 링크로 읽는 경로만 새 뷰 posts_detail이 맡는다.
--
-- OAuth 쓰기 차단(20261212000000)은 RESTRICTIVE 정책이라 여기서 바꾸는 PERMISSIVE 정책과 AND로 합쳐진다.
-- 새 테이블을 만들지 않으므로 deny_oauth_client_writes()를 다시 부를 필요가 없다.

BEGIN;

-- posts는 읽기 트래픽이 많다. 락을 오래 기다리며 요청을 줄 세우느니 5초 안에 못 잡으면 실패시킨다.
-- 한 트랜잭션이라 전부 롤백되고, 같은 마이그레이션을 다시 적용하면 된다.
SET LOCAL lock_timeout = '5s';

-- =============================================
-- 1. 값 이전
-- =============================================

ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_visibility_check;

UPDATE public.posts SET visibility = 'board' WHERE visibility = 'public';

ALTER TABLE public.posts
  ADD CONSTRAINT posts_visibility_check CHECK (visibility IN ('members', 'board', 'private'));
ALTER TABLE public.posts ALTER COLUMN visibility SET DEFAULT 'board';

-- 배포 순서와 무관하게 동작하게 한다. 마이그레이션이 먼저 적용되는 동안(또는 캐시된 옛 탭에서)
-- 옛 클라이언트는 'public'을 쓴다. CHECK가 거부하면 글 발행이 실패하므로 BEFORE 트리거로 옮긴다.
-- 옛 클라이언트가 모두 사라지면 이 트리거는 지워도 된다.
CREATE OR REPLACE FUNCTION public.normalize_legacy_post_visibility() RETURNS TRIGGER
SET search_path = ''
AS $$
BEGIN
  IF NEW.visibility = 'public' THEN
    NEW.visibility := 'board';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_normalize_legacy_post_visibility
  BEFORE INSERT OR UPDATE OF visibility ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.normalize_legacy_post_visibility();

-- =============================================
-- 2. 읽기 규칙
-- =============================================

-- 글 본문을 읽을 수 있는가. 작성자, 'board' 글의 게시판 멤버, 'members' 글의 로그인한 모든 회원.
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
        OR (p.visibility = 'board' AND public.has_board_access(p.board_id))
        OR (p.visibility = 'members' AND (SELECT auth.uid()) IS NOT NULL)
      )
  );
$$;

-- 글의 댓글, 답글, 좋아요, 반응을 읽을 수 있는가.
-- can_interact_with_post(작성자 또는 게시판 멤버, 공개 범위 무관)에 'members' 글의 로그인 회원을 더한다.
-- 쓰기 정책은 can_interact_with_post를 그대로 쓰므로 게시판 권한 없는 회원은 읽기만 한다.
CREATE OR REPLACE FUNCTION public.can_view_post_discussion(p_post_id TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.can_interact_with_post(p_post_id)
    OR EXISTS (
      SELECT 1
      FROM public.posts p
      WHERE p.id = p_post_id
        AND p.visibility = 'members'
        AND (SELECT auth.uid()) IS NOT NULL
    );
$$;

CREATE OR REPLACE FUNCTION public.can_view_reaction_discussion(p_comment_id TEXT, p_reply_id TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.comments c
    WHERE c.id = p_comment_id AND public.can_view_post_discussion(c.post_id)
  ) OR EXISTS (
    SELECT 1 FROM public.replies r
    WHERE r.id = p_reply_id AND public.can_view_post_discussion(r.post_id)
  );
$$;

REVOKE ALL ON FUNCTION public.can_view_post_discussion(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_view_reaction_discussion(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_view_post_discussion(TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_view_reaction_discussion(TEXT, TEXT) TO anon, authenticated, service_role;

-- posts: 작성자를 먼저 검사해서 자기 글을 읽을 때는 멤버십 조회를 하지 않는다.
DROP POLICY IF EXISTS "Posts are viewable by board members, and by their author" ON public.posts;
CREATE POLICY "Posts are viewable by author, board members, or all members"
  ON public.posts FOR SELECT USING (
    (SELECT auth.uid()) = author_id
    OR (visibility = 'board' AND public.has_board_access(board_id))
    OR (visibility = 'members' AND (SELECT auth.uid()) IS NOT NULL)
  );

DROP POLICY IF EXISTS "Comments are viewable by board members and the post author" ON public.comments;
CREATE POLICY "Comments are viewable by whoever can view the post discussion"
  ON public.comments FOR SELECT USING (public.can_view_post_discussion(post_id));

DROP POLICY IF EXISTS "Replies are viewable by board members and the post author" ON public.replies;
CREATE POLICY "Replies are viewable by whoever can view the post discussion"
  ON public.replies FOR SELECT USING (public.can_view_post_discussion(post_id));

DROP POLICY IF EXISTS "Likes are viewable by board members and the post author" ON public.likes;
CREATE POLICY "Likes are viewable by whoever can view the post discussion"
  ON public.likes FOR SELECT USING (public.can_view_post_discussion(post_id));

DROP POLICY IF EXISTS "Reactions are viewable by board members and the post author" ON public.reactions;
CREATE POLICY "Reactions are viewable by whoever can view the post discussion"
  ON public.reactions FOR SELECT USING (public.can_view_reaction_discussion(comment_id, reply_id));

-- =============================================
-- 3. 뷰
-- =============================================

-- posts_feed: 피드와 목록. 게시판 멤버와 작성자만 행을 본다(WHERE는 그대로).
-- 달라진 점은 본문 마스킹 조건뿐이다. 'public'이 'board'/'members'로 갈라졌다.
CREATE OR REPLACE VIEW public.posts_feed
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  p.id,
  p.board_id,
  p.author_id,
  p.author_name,
  p.title,
  CASE WHEN p.visibility IN ('board', 'members') OR auth.uid() = p.author_id
       THEN p.content ELSE NULL END AS content,
  CASE WHEN p.visibility IN ('board', 'members') OR auth.uid() = p.author_id
       THEN p.content_preview ELSE NULL END AS content_preview,
  CASE WHEN p.visibility IN ('board', 'members') OR auth.uid() = p.author_id
       THEN p.content_json ELSE NULL END AS content_json,
  CASE WHEN p.visibility IN ('board', 'members') OR auth.uid() = p.author_id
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

-- posts_detail: 글 주소로 들어와 한 글을 읽는 경로. 열 구성은 posts_feed와 같다.
-- posts_feed와 다른 점은 WHERE 하나다. 게시판 권한이 없어도 'members' 글의 행을 본다.
-- 뷰가 RLS를 우회하므로 이 WHERE가 유일한 문이다. posts 정책(2번)과 같은 규칙을 한 번 더 적는다.
-- 'board'와 'private' 글은 피드와 같다. 게시판 멤버에게 행이 보이고, 'private' 본문은 마스킹된다.
-- 로그인하지 않으면 auth.uid()가 NULL이라 행이 하나도 나오지 않는다.
CREATE VIEW public.posts_detail
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  p.id,
  p.board_id,
  p.author_id,
  p.author_name,
  p.title,
  CASE WHEN p.visibility IN ('board', 'members') OR auth.uid() = p.author_id
       THEN p.content ELSE NULL END AS content,
  CASE WHEN p.visibility IN ('board', 'members') OR auth.uid() = p.author_id
       THEN p.content_preview ELSE NULL END AS content_preview,
  CASE WHEN p.visibility IN ('board', 'members') OR auth.uid() = p.author_id
       THEN p.content_json ELSE NULL END AS content_json,
  CASE WHEN p.visibility IN ('board', 'members') OR auth.uid() = p.author_id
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
   OR public.has_board_access(p.board_id)
   OR (p.visibility = 'members' AND auth.uid() IS NOT NULL);

REVOKE ALL ON public.posts_detail FROM PUBLIC, anon;
GRANT SELECT ON public.posts_detail TO authenticated;

-- =============================================
-- 4. 글 발행 후 트리거
-- =============================================

-- 이 트리거는 질문 생성 Edge Function을 부른다. 조건을 "공개"에서 "나만이 아님"으로 바꾼다.
-- 'board'와 'members' 글이 대상이고 'private' 글은 함수에 닿지 않는다. 공지 글 제외 조건은 그대로다.
CREATE OR REPLACE FUNCTION notify_on_public_post() RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NEW.visibility <> 'private' AND NOT public.is_maegeul_poodle(NEW.author_id) THEN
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
