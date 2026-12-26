# AGENTS.md

프로젝트 전반의 에이전트 컨텍스트다. 사실만 적는다. 코드, 린트, 스크립트가 이미 보여 주는 내용은 적지 않는다.
도메인 용어는 [CONTEXT.md](./CONTEXT.md), 아키텍처 결정은 [docs/adr/](./docs/adr/)에 있다.

## 프로젝트

Daily Writing Friends. 기수(cohort) 기반 커뮤니티에서 매일 글쓰기 습관을 만드는 서비스다.

- 웹 앱: React, Vite, TypeScript (`apps/web`)
- 관리자 앱: Next.js (`apps/admin`). 자체 지침은 `apps/admin/CLAUDE.md`
- MCP 서버: `apps/mcp`
- 서버리스 로직: Supabase Edge Functions (Deno)
- DB, 인증: Supabase (Postgres, Google OAuth)
- 파일 저장: Firebase Storage. 호스팅 배포도 Firebase Hosting이다
- 패키지 매니저: pnpm 워크스페이스. 명령은 루트 `package.json`에서 실행한다

## 웹 앱 구조 규칙

- 기능(feature) 디렉터리는 계층 규칙을 따른다. 규칙은 린트가 집행하고 이유는 ADR-0001에 있다.
  - shared는 어떤 기능도 import하지 않는다.
  - core 기능(donator, user, post, comment)끼리는 서로 import해도 된다.
  - app 기능(board, draft, stats, notification, login, preview)은 shared와 core만 import한다. app끼리는 import하지 않는다.
  - `import type`은 방향과 무관하게 허용된다.
- 기존 위반은 `apps/web/eslint.config.js`의 baseline에 있다. 줄이기만 하고 늘리지 않는다.
- 커스텀 ESLint 규칙의 구현과 테스트는 루트 `eslint-local-rules/`에 있다. `apps/web/eslint-local-rules/`는 re-export만 한다. 이유는 web 린트가 그 디렉터리를 기준으로 규칙을 찾기 때문이다.

## 데이터와 인증

- 사용자 ID는 Supabase Auth UUID다. RLS 정책은 `auth.uid()`로 판정한다.
- 클라이언트는 anon 키와 로그인 세션으로 접근한다.
- 웹 앱에 Firebase Auth 의존성은 없다. 관리자 앱만 Firebase Auth로 로그인한다. 이유는 [ADR-0002](./docs/adr/0002-admin-supabase-server-routes.md)에 있다.
- 스키마는 `supabase/migrations`가 유일한 출처다.

## 환경변수

- 웹: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_FIREBASE_*`
- 웹(선택): `SENTRY_AUTH_TOKEN`
- 관리자: `NEXT_PUBLIC_FIREBASE_*`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`(서버 전용), `ADMIN_EMAILS`

## 스크립트

- 루트 스크립트는 ESM이다. `ts-node` 대신 `npx tsx`로 실행한다.
- 에러 핸들링 규칙은 [docs/ERROR_HANDLING.md](./docs/ERROR_HANDLING.md)를 따르고, `pnpm error-handling:check`로 기준선을 검사한다.

## 스킬

- 프로젝트 스킬은 `.agents/skills/<name>/SKILL.md`에 있다. `.claude/skills`는 그 디렉터리의 심볼릭 링크다.
- 로드 시점은 각 스킬 frontmatter의 `description`이 정한다.

## 관련 문서

- [인증과 라우팅](./docs/AUTHENTICATION_ROUTING.md)
- [디자인 시스템](./docs/design/README.md)
- [PR 검증 법](./docs/pr-verification-law.md)
- [QA 체계](./docs/qa-system.md): PR 소유권, verifier feedback 루프, 3회 상한
