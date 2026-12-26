# ADR-0002: 관리자 앱의 Supabase 접근은 서버 Route Handler로만 한다

Status: Accepted

## 배경

- 관리자 앱은 `SUPABASE_SERVICE_ROLE_KEY`가 필요하다. RLS를 우회해야 하는 쓰기(보드 승인 등)가 있고, 웹 앱 RLS 정책도 이를 전제로 한다.
- 클라이언트 컴포넌트가 이 키를 읽으면 브라우저 번들에 들어가지 않아 동작하지 않는다. 키에 `NEXT_PUBLIC_`을 붙이면 모든 방문자에게 DB 전체 권한이 노출된다. 과거에 이 유출이 실제로 있었다.
- 관리자 인증은 Firebase Auth(ID 토큰 + 이메일 허용 목록)다. Supabase `auth.jwt()` 클레임이 없으므로 관리자용 RLS 정책을 둘 수 없다.

## 결정

- 관리자 앱의 모든 Supabase 호출은 `/api/admin/**` Route Handler(서버)를 거친다. 클라이언트는 `@/apis/admin-api`만 쓴다.
- service role 키는 서버 전용 모듈에서만 읽는다. 클라이언트에서 `@/lib/supabase`를 import하면 ESLint가 막는다.
- 모든 Route Handler는 같은 래퍼로 감싼다. 래퍼는 Firebase ID 토큰을 검증하고 허용 목록을 확인한다.
  - 토큰 알고리즘은 고정하고 클레임은 명시적으로 검증한다.
  - 허용 목록이 비었거나 환경변수가 없으면 요청을 거부한다(fail closed).
- 상태를 바꾸는 변이는 조건부 업데이트로 멱등하게 만들고, 감사 로그를 남긴다.

## 기각한 대안

- `NEXT_PUBLIC_` 접두사 복원: 유출 사고를 다시 연다.
- anon 키와 관리자 RLS 정책: 관리자 인증이 Firebase라 판정할 클레임이 없다. 인증을 먼저 옮겨야 한다.
- Server Actions: 변이가 React 트리에 묶여 음성 인증 테스트가 어렵고, 관리자 앱을 Next.js에서 분리하기 어려워진다.

## 결과

- HTTP 표면이 `curl`로 테스트 가능한 단일 계약이 된다.
- 토큰 폐기는 Firebase ID 토큰 수명(1시간)보다 짧게 할 수 없다. 허용 목록 교체와 감사 로그가 보완책이다.
