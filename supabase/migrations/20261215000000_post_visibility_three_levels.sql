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

-- 락을 오래 잡지 않으려고 네 구간으로 나눈다. 구간마다 따로 커밋한다.
-- 도중에 실패해도 다시 적용하면 되도록 모든 구간이 멱등이다(IF EXISTS, OR REPLACE, DROP 후 CREATE).
--   구간 1 (짧은 ACCESS EXCLUSIVE): 옛 CHECK를 지우고 과도기 CHECK를 NOT VALID로 건다.
--     NOT VALID는 기존 행을 훑지 않아서 즉시 끝난다. 과도기 CHECK는 옛 값('public')과 새 값을 모두 허용한다.
--     NOT VALID여도 새 행과 고쳐 쓰는 행에는 적용되므로, 값을 옮기는 동안 카운터 트리거가 'public' 행을
--     UPDATE해도 실패하지 않으려면 옛 값을 허용해야 한다. 옛 클라이언트 호환 트리거도 여기서 건다.
--   구간 2 (락 없음, 행 락만): 값을 옮긴다. 테이블 락이 없어 읽기는 막히지 않는다.
--   구간 3 (짧은 ACCESS EXCLUSIVE): 과도기 CHECK를 엄격한 CHECK(NOT VALID)로 바꾼다. 역시 즉시 끝난다.
--   구간 4 (SHARE UPDATE EXCLUSIVE): VALIDATE CONSTRAINT. 읽기와 쓰기를 막지 않고 기존 행을 검사한다.
--   그 뒤 정책, 함수, 뷰는 마지막 짧은 구간에서 바꾼다.
-- 예전에는 한 트랜잭션에서 DROP -> 전체 UPDATE -> ADD CONSTRAINT 순서로 해서 posts 읽기가 전 구간 막혔다.
--
-- visibility는 NULL을 허용한다(예전 CHECK도 허용했다). 운영 데이터에 NULL이 있는지 여기서 알 수 없어 NOT NULL로
-- 바꾸지 않는다. NULL 행은 값을 옮기지 않고 그대로 둔다. NULL은 어떤 정책 조건('board', 'members')도 만족하지
-- 못하므로 예전처럼 작성자만 읽고, 알림 트리거도 건너뛰고, 웹 파서는 'private'처럼 닫는다.

-- =============================================
-- 1. 구간 1: 과도기 제약과 호환 트리거
-- =============================================

BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_visibility_check;
ALTER TABLE public.posts
  ADD CONSTRAINT posts_visibility_check
  CHECK (visibility IN ('members', 'board', 'private', 'public')) NOT VALID;
ALTER TABLE public.posts ALTER COLUMN visibility SET DEFAULT 'board';

-- 배포 순서와 무관하게 동작하게 한다. 마이그레이션이 먼저 적용되는 동안(또는 캐시된 옛 탭에서)
-- 옛 클라이언트는 'public'을 쓴다. 새 CHECK가 거부하면 글 발행이 실패하므로 BEFORE 트리거로 옮긴다.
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

DROP TRIGGER IF EXISTS trg_normalize_legacy_post_visibility ON public.posts;
CREATE TRIGGER trg_normalize_legacy_post_visibility
  BEFORE INSERT OR UPDATE OF visibility ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.normalize_legacy_post_visibility();

-- 값을 옮기는 동안(구간 2)과 그 직후에는 'public'과 'board' 행이 섞여 있다. 마지막 구간에서 정책과 뷰를 바꿀
-- 때까지 옛 정책이 'public'만 허용하면 같은 기수의 다른 멤버에게 'board' 글이 0행으로 보이고 피드 본문이
-- 마스킹된다. 그래서 정책과 posts_feed 마스킹을 먼저 두 값 모두 허용하는 모양으로 바꿔 둔다.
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

-- =============================================
-- 구간 2: 값 이전 (테이블 락 없음)
-- =============================================

UPDATE public.posts SET visibility = 'board' WHERE visibility = 'public';

-- =============================================
-- 구간 3, 4: 엄격한 제약
-- =============================================

BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_visibility_check;
ALTER TABLE public.posts
  ADD CONSTRAINT posts_visibility_check CHECK (visibility IN ('members', 'board', 'private')) NOT VALID;
COMMIT;

ALTER TABLE public.posts VALIDATE CONSTRAINT posts_visibility_check;

-- 임시 저장 글도 공개 범위를 기억한다. "나만"으로 쓰던 글을 불러왔을 때 기본값으로 풀려서
-- 의도하지 않게 넓게 공개되는 일을 막는다. NULL은 "정한 적 없음"이고 불러올 때 기본값이 된다.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.drafts ADD COLUMN IF NOT EXISTS visibility TEXT;
ALTER TABLE public.drafts DROP CONSTRAINT IF EXISTS drafts_visibility_check;
ALTER TABLE public.drafts
  ADD CONSTRAINT drafts_visibility_check CHECK (visibility IN ('members', 'board', 'private')) NOT VALID;
COMMIT;
ALTER TABLE public.drafts VALIDATE CONSTRAINT drafts_visibility_check;

-- 이후 정책, 함수, 뷰.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- =============================================
-- 2. 읽기 규칙
-- =============================================

-- can_read_post는 20261020 이후 어떤 정책도 쓰지 않는 죽은 함수였다. 규칙이 두 군데에 남아 어긋나지 않도록 지운다.
-- 글 본문 읽기 규칙은 아래 posts SELECT 정책과 posts_detail 뷰에 있고 SQL 테스트가 같은 결과를 확인한다.
DROP FUNCTION IF EXISTS public.can_read_post(TEXT);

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
DROP POLICY IF EXISTS "Posts are viewable by author, board members, or all members" ON public.posts;
CREATE POLICY "Posts are viewable by author, board members, or all members"
  ON public.posts FOR SELECT USING (
    (SELECT auth.uid()) = author_id
    OR (visibility = 'board' AND public.has_board_access(board_id))
    OR (visibility = 'members' AND (SELECT auth.uid()) IS NOT NULL)
  );

DROP POLICY IF EXISTS "Comments are viewable by board members and the post author" ON public.comments;
DROP POLICY IF EXISTS "Comments are viewable by whoever can view the post discussion" ON public.comments;
CREATE POLICY "Comments are viewable by whoever can view the post discussion"
  ON public.comments FOR SELECT USING (public.can_view_post_discussion(post_id));

DROP POLICY IF EXISTS "Replies are viewable by board members and the post author" ON public.replies;
DROP POLICY IF EXISTS "Replies are viewable by whoever can view the post discussion" ON public.replies;
CREATE POLICY "Replies are viewable by whoever can view the post discussion"
  ON public.replies FOR SELECT USING (public.can_view_post_discussion(post_id));

DROP POLICY IF EXISTS "Likes are viewable by board members and the post author" ON public.likes;
DROP POLICY IF EXISTS "Likes are viewable by whoever can view the post discussion" ON public.likes;
CREATE POLICY "Likes are viewable by whoever can view the post discussion"
  ON public.likes FOR SELECT USING (public.can_view_post_discussion(post_id));

DROP POLICY IF EXISTS "Reactions are viewable by board members and the post author" ON public.reactions;
DROP POLICY IF EXISTS "Reactions are viewable by whoever can view the post discussion" ON public.reactions;
CREATE POLICY "Reactions are viewable by whoever can view the post discussion"
  ON public.reactions FOR SELECT USING (public.can_view_reaction_discussion(comment_id, reply_id));

-- =============================================
-- 2-1. 댓글과 답글이 다른 글로 옮겨 가지 못하게 한다
-- =============================================
-- comments와 replies의 UPDATE 정책은 작성자 본인 확인(auth.uid() = user_id)뿐이다. SELECT가 'members' 글에
-- 열리면 자기 댓글의 post_id를 다른 기수의 'members' 글로 고쳐서, INSERT 정책(can_interact_with_post)을 거치지
-- 않고 그 글에 댓글을 달 수 있다. replies.comment_id도 같다(남의 댓글 아래로 답글을 옮긴다).
-- 쓰기 정책 문장(WITH CHECK)을 늘리는 대신 두 열을 아예 못 바꾸게 한다. 댓글을 고치는 화면은 내용만 바꾸므로
-- 정상 흐름에 영향이 없고, 규칙이 INSERT 정책 한 곳에 남는다.
-- likes와 reactions는 UPDATE 정책이 없어 RLS가 UPDATE를 모두 거부한다.
CREATE OR REPLACE FUNCTION public.reject_comment_reparenting() RETURNS TRIGGER
SET search_path = ''
AS $$
BEGIN
  IF NEW.post_id IS DISTINCT FROM OLD.post_id THEN
    RAISE EXCEPTION 'post_id of a comment cannot be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- comments에는 comment_id 열이 없다. 한 함수에서 NEW.comment_id를 참조하면 comments 행에서 필드가 없다는 오류가
-- 나므로 테이블마다 함수를 나눈다. 같은 값으로 보내는 UPDATE(전체 행 PATCH, upsert)는 통과한다.
CREATE OR REPLACE FUNCTION public.reject_reply_reparenting() RETURNS TRIGGER
SET search_path = ''
AS $$
BEGIN
  IF NEW.post_id IS DISTINCT FROM OLD.post_id THEN
    RAISE EXCEPTION 'post_id of a reply cannot be changed' USING ERRCODE = '42501';
  END IF;
  IF NEW.comment_id IS DISTINCT FROM OLD.comment_id THEN
    RAISE EXCEPTION 'comment_id of a reply cannot be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_reject_comment_reparenting ON public.comments;
CREATE TRIGGER trg_reject_comment_reparenting
  BEFORE UPDATE OF post_id ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.reject_comment_reparenting();

DROP TRIGGER IF EXISTS trg_reject_reply_reparenting ON public.replies;
CREATE TRIGGER trg_reject_reply_reparenting
  BEFORE UPDATE OF post_id, comment_id ON public.replies
  FOR EACH ROW EXECUTE FUNCTION public.reject_reply_reparenting();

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
CREATE OR REPLACE VIEW public.posts_detail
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

-- 뷰에는 기본 권한이 따라붙는다. 쓰기 권한까지 남지 않도록 전부 걷고 SELECT만 준다.
REVOKE ALL ON public.posts_detail FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.posts_detail TO authenticated;

-- =============================================
-- 4. 글 발행 후 트리거
-- =============================================

-- 이 트리거는 질문 생성 Edge Function을 부른다. 조건을 "공개"에서 "나만이 아님"으로 바꾼다.
-- 허용 목록이다: 'board'와 'members' 글만 대상이다. 'private'과 NULL, 앞으로 생길 값은 함수에 닿지 않는다. 공지 글 제외 조건은 그대로다.
CREATE OR REPLACE FUNCTION notify_on_public_post() RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NEW.visibility IN ('board', 'members') AND NOT public.is_maegeul_poodle(NEW.author_id) THEN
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
