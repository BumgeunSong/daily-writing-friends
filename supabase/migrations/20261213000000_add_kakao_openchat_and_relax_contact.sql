-- 카카오톡 오픈채팅 직접 입장 방식으로 전환.
-- 1) 링크와 참여코드를 담을 단일 행 테이블. 값은 운영자가 Supabase 대시보드에서 직접 넣는다.
-- 2) 신규 가입에서 전화번호/카카오톡 ID를 더 받지 않으므로 "온보딩 완료면 연락처 필수" 제약을 푼다.

-- 테이블 락 대기열에서 다른 요청을 오래 막지 않도록 5초 안에 락을 못 잡으면 실패시킨다.
-- 한 트랜잭션이라 실패하면 전부 롤백되고, 다시 적용하면 된다.
SET lock_timeout = '5s';

-- 1. 단일 행 설정 테이블. id 를 true 로 고정해 행이 둘 이상 생길 수 없게 한다.
CREATE TABLE public.kakao_openchat (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  link TEXT,
  join_code TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 빈 자리만 만든다. 실제 링크와 코드는 넣지 않는다(비어 있으면 앱이 안내를 숨기거나 "준비 중"으로 보여 준다).
INSERT INTO public.kakao_openchat (id) VALUES (true);

ALTER TABLE public.kakao_openchat ENABLE ROW LEVEL SECURITY;

-- 로그인한 사용자만 읽는다. 쓰기 정책은 없으므로 service_role(대시보드)만 바꿀 수 있다.
CREATE POLICY kakao_openchat_select_authenticated
  ON public.kakao_openchat
  FOR SELECT
  TO authenticated
  USING (true);

-- 기본 권한이 넓게 열려 있으므로 anon 접근과 authenticated 의 쓰기를 명시적으로 회수한다.
REVOKE ALL ON public.kakao_openchat FROM anon, authenticated;
GRANT SELECT ON public.kakao_openchat TO authenticated;
GRANT ALL ON public.kakao_openchat TO service_role;

-- OAuth(MCP 등 외부 앱) 토큰의 쓰기를 막는 가드. 모든 public 테이블에 필요하다.
SELECT public.deny_oauth_client_writes('public.kakao_openchat');

-- 2. 연락처 필수 제약 해제. 기존 phone_number/kakao_id 값은 그대로 둔다(컬럼은 이미 NULL 허용).
ALTER TABLE public.users
  DROP CONSTRAINT IF EXISTS users_contact_required_when_onboarded;

RESET lock_timeout;
