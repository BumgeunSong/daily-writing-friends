-- 인기 글을 모든 회원 공개('members')로 올리고 저자에게 알린다.
--
-- 규칙
--   대상: visibility = 'board' 이고 promoted_at IS NULL 인 글. private, members 는 자연히 빠진다.
--   제외: 매글푸들 글(공지와 캐릭터 글은 작성자가 매글푸들 하나뿐이다).
--   점수: 작성자 본인이 단 댓글, 답글, 좋아요를 뺀 합이 10 이상. 작성 후 48시간이 지나야 한다.
--   한 번만: 올릴 때 promoted_at 을 기록한다. 저자가 board 로 되돌려도 promoted_at 이 남아 다시 올리지 않는다.
--   소급 없음: app_config 'popular_promotion_since' 이후에 쓴 글만 대상이다. 키가 없으면 아무것도 올리지 않는다.
--   중단: app_config 'popular_promotion_enabled' 가 'true' 가 아니면 멈춘다.
--
-- 승격과 알림은 한 트랜잭션에서 SQL 이 직접 쓴다. Edge Function 을 거치지 않아 알림이 새지 않는다.
-- 알림 행의 actor 는 저자 본인이다(actor_id NOT NULL, 시스템 actor 없음).
--
-- 롤백: supabase/rollbacks/20261230000000_promote_popular_posts.down.sql

BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS promoted_at timestamptz;

-- type CHECK 에 post_promoted 추가. 새 제약이 옛 허용값의 상위집합이라 VALIDATE 가 실패하지 않는다.
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'comment_on_post',
  'reply_on_comment',
  'reply_on_post',
  'reaction_on_comment',
  'reaction_on_reply',
  'like_on_post',
  'mention_on_comment',
  'mention_on_reply',
  'post_promoted'
)) NOT VALID;
ALTER TABLE public.notifications VALIDATE CONSTRAINT notifications_type_check;

CREATE OR REPLACE FUNCTION public.promote_popular_posts()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_since timestamptz;
  v_promoted integer;
BEGIN
  IF COALESCE(public.get_app_config('popular_promotion_enabled'), '') <> 'true' THEN
    RETURN 0;
  END IF;
  v_since := NULLIF(public.get_app_config('popular_promotion_since'), '')::timestamptz;
  IF v_since IS NULL THEN
    RETURN 0;
  END IF;

  WITH candidates AS (
    SELECT p.id
    FROM public.posts p
    WHERE p.visibility = 'board'
      AND p.promoted_at IS NULL
      AND NOT public.is_maegeul_poodle(p.author_id)
      AND p.created_at > v_since
      AND p.created_at <= now() - interval '48 hours'
      AND p.engagement_score >= 10
      AND (
        (SELECT count(*) FROM public.comments c WHERE c.post_id = p.id AND c.user_id <> p.author_id)
        + (SELECT count(*) FROM public.replies r WHERE r.post_id = p.id AND r.user_id <> p.author_id)
        + (SELECT count(*) FROM public.likes l WHERE l.post_id = p.id AND l.user_id <> p.author_id)
      ) >= 10
    FOR UPDATE OF p SKIP LOCKED
  ),
  promoted AS (
    UPDATE public.posts p
    SET visibility = 'members', promoted_at = now()
    FROM candidates c
    WHERE p.id = c.id
    RETURNING p.id, p.board_id, p.author_id
  ),
  notified AS (
    INSERT INTO public.notifications (recipient_id, type, actor_id, board_id, post_id, message, read)
    SELECT
      pr.author_id,
      'post_promoted',
      pr.author_id,
      pr.board_id,
      pr.id,
      '회원님의 글이 인기 글로 선정되어 모든 회원에게 공개되었어요. 원하지 않으시면 이 알림을 눌러 글 수정 페이지에서 공개 범위를 바꿔 주세요.',
      false
    FROM promoted pr
    ON CONFLICT DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO v_promoted FROM promoted;

  RETURN v_promoted;
END;
$$;

REVOKE ALL ON FUNCTION public.promote_popular_posts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.promote_popular_posts() TO service_role;

-- pg_cron 을 켤 수 없는 환경에서도 마이그레이션이 깨지지 않게 예외를 경고로 바꾼다.
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  PERFORM cron.schedule('promote-popular-posts', '*/5 * * * *', 'SELECT public.promote_popular_posts()');
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'promote-popular-posts not scheduled (pg_cron unavailable): %', SQLERRM;
END;
$$;

COMMIT;
