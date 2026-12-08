-- 매글푸들 이름 사칭 방지.
--
-- 일반 사용자가 닉네임, 실명, 글/댓글/답글/좋아요/반응에 저장되는 이름을 "매글푸들"로 넣으면
-- 공지 캐릭터를 사칭할 수 있다. 매글푸들 계정이 아닌 행이 이 이름을 갖는 쓰기를 거부한다.
--
--   - 비교: NFKC 정규화(자모 시퀀스는 완성형으로, 호환 문자는 표준 문자로), 보이지 않는 문자와 공백 제거,
--     다시 NFKC, 소문자 변환 순서로 정규화한 뒤 "매글푸들"과 같은지 본다. "매 글 푸 들", NFD 자모,
--     soft hyphen, 한글 필러, 방향 제어 문자, variation selector를 섞은 변형도 막힌다.
--     "매글푸들 운영자", "매글푸들팬"처럼 다른 글자가 붙은 이름은 막지 않는다(정상 닉네임 오탐 방지).
--     같은 규칙이 apps/web/src/post/utils/noticeRules.ts의 normalizeNameForComparison에도 있다.
--   - 통과: 행의 주인이 매글푸들 계정이거나, 클라이언트 역할(anon, authenticated)이 아닌 경우.
--     service role(운영 스크립트), 마이그레이션, 관리자 SQL은 current_user가 그 외 역할이라 통과한다.
--   - UPDATE는 해당 이름 컬럼 값이 실제로 바뀔 때만 검사한다. 이미 같은 이름을 가진 기존 사용자가
--     다른 필드를 고쳐도 막히지 않는다. 기존 행은 건드리지 않는다.

BEGIN;

-- 비교용 정규화. NFKC 한 번으로는 필러와 NFD 자모 사이에 낀 보이지 않는 문자를 못 지우므로
-- (정규화, 제거, 정규화) 순서로 한다. 제거 대상: 공백, soft hyphen(00AD), CGJ(034F),
-- 한글 필러(115F, 1160, 3164, FFA0), mongolian VS(180B-180E), zero-width와 LRM/RLM(200B-200F),
-- bidi 제어(202A-202E, 2060-2064, 2066-2069), variation selector(FE00-FE0F), BOM(FEFF).
CREATE OR REPLACE FUNCTION public.normalize_name_for_comparison(p_name TEXT) RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
SET search_path = ''
AS $$
  SELECT lower(
    normalize(
      pg_catalog.regexp_replace(
        normalize(p_name, NFKC),
        '[\s\u00ad\u034f\u115f\u1160\u3164\uffa0\u180b-\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufe00-\ufe0f\ufeff]',
        '', 'g'),
      NFKC))
$$;

-- TG_ARGV[0] = 행의 주인을 가리키는 컬럼, TG_ARGV[1..] = 검사할 이름 컬럼들.
CREATE OR REPLACE FUNCTION public.reject_maegeul_poodle_name() RETURNS TRIGGER
SET search_path = ''
AS $$
DECLARE
  new_row JSONB := to_jsonb(NEW);
  old_row JSONB := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE NULL END;
  owner_id UUID := (new_row ->> TG_ARGV[0])::uuid;
  name_column TEXT;
  name_value TEXT;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') OR public.is_maegeul_poodle(owner_id) THEN
    RETURN NEW;
  END IF;

  FOR i IN 1 .. TG_NARGS - 1 LOOP
    name_column := TG_ARGV[i];
    name_value := new_row ->> name_column;
    IF name_value IS NULL THEN
      CONTINUE;
    END IF;
    IF old_row IS NOT NULL AND (old_row ->> name_column) IS NOT DISTINCT FROM name_value THEN
      CONTINUE;
    END IF;
    IF public.normalize_name_for_comparison(name_value) = '매글푸들' THEN
      RAISE EXCEPTION '"매글푸들"은 공지 캐릭터의 이름이라 사용할 수 없어요. 다른 이름을 입력해 주세요.'
        USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.reject_maegeul_poodle_name() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_reject_maegeul_poodle_name ON public.users;
CREATE TRIGGER trg_reject_maegeul_poodle_name
  BEFORE INSERT OR UPDATE OF nickname, real_name ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.reject_maegeul_poodle_name('id', 'nickname', 'real_name');

DROP TRIGGER IF EXISTS trg_reject_maegeul_poodle_name ON public.posts;
CREATE TRIGGER trg_reject_maegeul_poodle_name
  BEFORE INSERT OR UPDATE OF author_name ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.reject_maegeul_poodle_name('author_id', 'author_name');

DROP TRIGGER IF EXISTS trg_reject_maegeul_poodle_name ON public.comments;
CREATE TRIGGER trg_reject_maegeul_poodle_name
  BEFORE INSERT OR UPDATE OF user_name ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.reject_maegeul_poodle_name('user_id', 'user_name');

DROP TRIGGER IF EXISTS trg_reject_maegeul_poodle_name ON public.replies;
CREATE TRIGGER trg_reject_maegeul_poodle_name
  BEFORE INSERT OR UPDATE OF user_name ON public.replies
  FOR EACH ROW EXECUTE FUNCTION public.reject_maegeul_poodle_name('user_id', 'user_name');

DROP TRIGGER IF EXISTS trg_reject_maegeul_poodle_name ON public.likes;
CREATE TRIGGER trg_reject_maegeul_poodle_name
  BEFORE INSERT OR UPDATE OF user_name ON public.likes
  FOR EACH ROW EXECUTE FUNCTION public.reject_maegeul_poodle_name('user_id', 'user_name');

DROP TRIGGER IF EXISTS trg_reject_maegeul_poodle_name ON public.reactions;
CREATE TRIGGER trg_reject_maegeul_poodle_name
  BEFORE INSERT OR UPDATE OF user_name ON public.reactions
  FOR EACH ROW EXECUTE FUNCTION public.reject_maegeul_poodle_name('user_id', 'user_name');

COMMIT;
