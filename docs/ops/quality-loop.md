# Quality loop: Sentry Autofix

프로덕션 Sentry 에러를 수동으로 고치는 로컬 루프다. GitHub Actions, 스케줄, API 키, 자동 머지는 쓰지 않는다. 오너 Mac의 Claude Pro 구독으로만 돈다.

## 실행

- Orca에서 Fix bot에게 `<issue-id> 고쳐줘` (예: `DAILY-WRITING-FRIENDS-S0 고쳐줘`).
- 또는 Claude Code에서 `sentry-autofix` 스킬을 직접 실행한다.
- 사전 판정만 보고 싶으면: `node scripts/sentry-autofix/check-issue.mjs <ISSUE-ID>` (LLM 토큰 0).

## 로컬 설정 (최초 1회)

1. Sentry에서 User Auth Token을 만든다. 스코프는 `event:read` (이슈 조회용 `project:read` 포함 가능). 로컬 전용이다.
2. repo 루트 `.env`(gitignore됨)에 `SENTRY_AUTH_TOKEN=...` 을 넣거나 셸 환경변수로 준다.
3. org `bumgeun-song`, project `daily-writing-friends`, region `https://us.sentry.io`.

## 대상 기준

`scripts/sentry-autofix/criteria.json` 의 `check` 를 고치면 된다. 모두 만족해야 PASS.

- 최근 14일 안에 발생, status unresolved
- 사용자 2명 이상 또는 핵심 흐름(글쓰기, 제출, 로그인, 이미지 업로드)
- environment production
- 최상단 in-app 프레임이 `apps/web/src` (node_modules, 확장 프로그램 제외)
- 테스트 트래픽(`/test/`, `e2e-`, `test-board`, `sentry-probe`, `localhost`) 아님

## 검증 게이트

`node scripts/sentry-autofix/verify.mjs <회귀 테스트>...` 가 순서대로 실행하고 첫 실패에서 멈춘다.

1. red-green: fix에서 통과, base(merge-base) worktree에서는 실패해야 한다.
2. `pnpm type-check`, lint(diff에 포함된 파일의 error만), `pnpm test:run` 전체.
3. 테스트 무결성: 기존 테스트의 삭제, 순감소, `.skip/.only/.todo/xit` 추가 금지.
4. diff 크기: 새 테스트 제외 5파일, 150줄 이내 (`criteria.json` 의 `verify`).

## 승인 규칙

- PR은 항상 draft. 머지는 오너만 한다.
- 열린 autofix PR 최대 3개, 같은 이슈 중복 PR 금지, 한 번에 이슈 1개.
- 워크플로 파일과 의존성은 건드리지 않는다.

## 롤백

PR을 revert 하고 `fix/sentry-*` 브랜치를 삭제한다. 머지 전이면 draft PR을 닫고 브랜치만 지운다.

## 토큰 예산

- 판정, 게이트, 표 생성은 스크립트가 한다. LLM은 원인 분석, 테스트, 수정에만 쓴다.
- 스킬은 in-app 프레임 파일만 읽고 최대 40턴이다.
- 원인이 모호하면 추측 대신 중단하고 볼 로그를 남긴다.

## Free 플랜 제약

- Seer Autofix 사용 안 함.
- Replays 월 50건. 모호한 이슈에만 아껴 쓴다.
- Uptime 모니터 1/1.
