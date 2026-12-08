-- 매글푸들 공지 글.
--
-- 매글푸들은 로그인할 수 없는 전용 user 행이다. 공지 글은 이 user가 작성한 글이고,
-- "공지인가"의 유일한 판별 기준은 작성자가 매글푸들인지다(is_maegeul_poodle).
-- 글에 별도 is_notice 플래그를 두지 않는다. 같은 기준 하나로 글, 댓글, 답글, 알림,
-- 통계 제외를 모두 판별해야 기준이 갈라지지 않는다.
--
-- 공지 전용 필드(pin 시각, 뱃지, CTA)는 posts 컬럼이지만 매글푸들 글에만 값을 가질 수 있다.
-- 운영 적용은 owner가 한다. 이 파일은 posts_feed에 컬럼을 끝에만 추가하므로
-- 새 프론트엔드가 배포되기 전에 적용해도 기존 클라이언트는 영향이 없다.

BEGIN;

-- =============================================
-- 1. 판별 함수
-- =============================================

-- 고정 id. 환경(로컬, 운영)과 무관하게 같은 값이라 스크립트와 앱이 상수로 참조한다.
CREATE OR REPLACE FUNCTION public.is_maegeul_poodle(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT p_user_id = '00000000-0000-4000-8000-00000000d001'::uuid;
$$;

-- =============================================
-- 2. 매글푸들 user 행 (로그인 불가)
-- =============================================
-- users.id는 auth.users(id)를 참조하므로 auth 행이 먼저 필요하다.
-- 로그인 차단: 비밀번호 해시가 비어 있어 비밀번호 로그인이 불가능하고,
-- banned_until이 9999년이라 OTP/매직링크로도 세션이 발급되지 않는다.
-- 'infinity'는 GoTrue(Go)가 시각으로 읽지 못해 사용자 조회 전체가 500으로 실패하므로 쓰지 않는다.
-- identities 행이 없어 OAuth 연결도 없다. 이메일은 수신 불가한 .invalid 도메인이다.
-- 토큰 컬럼은 NULL이 아닌 빈 문자열이어야 한다. GoTrue가 문자열로 읽다가 사용자 조회 전체가 500으로 실패한다.
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  raw_app_meta_data, raw_user_meta_data, banned_until, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  '00000000-0000-4000-8000-00000000d001',
  'authenticated',
  'authenticated',
  'maegeul-poodle@no-login.invalid',
  '',
  '{}'::jsonb,
  '{}'::jsonb,
  '9999-12-31 00:00:00+00',
  now(),
  now(),
  '', '', '', '', '', '', '', ''
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.users (id, real_name, nickname, profile_photo_url)
VALUES (
  '00000000-0000-4000-8000-00000000d001',
  '매글푸들',
  '매글푸들',
  '/maegeul-poodle-avatar.webp'
) ON CONFLICT (id) DO NOTHING;

-- =============================================
-- 3. posts: 공지 전용 필드
-- =============================================

ALTER TABLE public.posts
  ADD COLUMN notice_pinned_at TIMESTAMPTZ,
  ADD COLUMN notice_badge TEXT,
  ADD COLUMN notice_cta_label TEXT,
  ADD COLUMN notice_cta_url TEXT;

-- 매글푸들 글이 아니면 공지 필드는 비어 있어야 한다.
ALTER TABLE public.posts ADD CONSTRAINT posts_notice_fields_author_check CHECK (
  public.is_maegeul_poodle(author_id)
  OR (
    notice_pinned_at IS NULL
    AND notice_badge IS NULL
    AND notice_cta_label IS NULL
    AND notice_cta_url IS NULL
  )
);

-- 뱃지와 CTA 라벨: 선택, 공백만이면 안 되고 최대 20자.
ALTER TABLE public.posts ADD CONSTRAINT posts_notice_badge_check CHECK (
  notice_badge IS NULL
  OR (char_length(btrim(notice_badge)) BETWEEN 1 AND 20 AND notice_badge = btrim(notice_badge))
);
ALTER TABLE public.posts ADD CONSTRAINT posts_notice_cta_label_check CHECK (
  notice_cta_label IS NULL
  OR (char_length(btrim(notice_cta_label)) BETWEEN 1 AND 20 AND notice_cta_label = btrim(notice_cta_label))
);

-- CTA 링크: 앱 내부 경로("/"로 시작, "//"나 "/\" 제외) 또는 https만. javascript:, data: 등은 모두 거부한다.
-- 공백과 제어문자는 어떤 형태에서도 허용하지 않는다. 라벨과 링크는 함께 있거나 함께 없다.
ALTER TABLE public.posts ADD CONSTRAINT posts_notice_cta_url_check CHECK (
  notice_cta_url IS NULL
  OR (
    char_length(notice_cta_url) <= 2048
    AND notice_cta_url !~ '[[:space:][:cntrl:]\\]'
    AND (notice_cta_url ~ '^/([^/]|$)' OR notice_cta_url ~ '^https://[^/]')
  )
);
ALTER TABLE public.posts ADD CONSTRAINT posts_notice_cta_pair_check CHECK (
  (notice_cta_label IS NULL) = (notice_cta_url IS NULL)
);

-- pin된 공지 목록: 게시판별, 최신 pin이 위.
CREATE INDEX idx_posts_board_notice_pinned
  ON public.posts (board_id, notice_pinned_at DESC)
  WHERE notice_pinned_at IS NOT NULL;

-- =============================================
-- 4. posts_feed: 공지 필드와 판별 결과 노출
-- =============================================
-- 컬럼을 끝에만 추가한다(CREATE OR REPLACE VIEW 제약). 본문 마스킹과 접근 조건은 그대로다.
CREATE OR REPLACE VIEW posts_feed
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
FROM posts p
LEFT JOIN boards b ON b.id = p.board_id
LEFT JOIN users u ON u.id = p.author_id
WHERE auth.uid() = p.author_id
   OR public.has_board_access(p.board_id);

GRANT SELECT ON posts_feed TO anon, authenticated;

-- =============================================
-- 5. 알림 차단
-- =============================================
-- 모든 알림은 notifications INSERT로 모이므로 여기서 한 번에 막는다.
--   - 행위자가 매글푸들: 공지 글, 매글푸들 댓글/답글에서 생기는 알림
--   - 수신자가 매글푸들: 사용자가 공지 글/매글푸들 댓글에 남긴 반응에서 생기는 알림
-- Edge Function 배포 순서와 무관하게 동작하도록 DB에서 막는다.
-- RETURN NULL은 에러 없이 행만 건너뛴다. 호출한 Edge Function은 정상 종료한다.
CREATE OR REPLACE FUNCTION public.skip_maegeul_poodle_notifications() RETURNS TRIGGER
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.is_maegeul_poodle(NEW.actor_id) OR public.is_maegeul_poodle(NEW.recipient_id) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.skip_maegeul_poodle_notifications() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_skip_maegeul_poodle_notifications
  BEFORE INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.skip_maegeul_poodle_notifications();

-- 공지 글은 개인화 질문 생성 대상이 아니다. 함수 호출 자체를 건너뛴다.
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
