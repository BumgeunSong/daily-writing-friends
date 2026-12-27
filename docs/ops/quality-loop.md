# Quality loop: Sentry Autofix

## Why this lives here

- 이 문서는 사람용 운영 문서다. 왜 하는지, 어떻게 돌리는지, 규칙, 롤백, 주간 점검을 다룬다.
- 에이전트가 따르는 절차는 [`.agents/skills/sentry-autofix/SKILL.md`](../../.agents/skills/sentry-autofix/SKILL.md) 에만 있다. 여기에 복제하지 않는다.
- 판정 기준과 모든 수치 한도는 [`scripts/sentry-autofix/criteria.json`](../../scripts/sentry-autofix/criteria.json) 이 유일한 출처다.

## 목적

프로덕션 Sentry 에러를 오너가 수동으로 시작해 고치는 로컬 루프다. 스케줄, GitHub Actions, 자동 머지는 없다.

## 실행

- Orca에서 Fix bot에게 `<issue-id> 고쳐줘`.
- 또는 Claude Code에서 `sentry-autofix` 스킬을 실행한다.
- 판정만 보려면 `node scripts/sentry-autofix/check-issue.mjs <ISSUE-ID>` (LLM 없음).

## 로컬 설정

Sentry 토큰을 읽기 권한(`event:read`)으로 만들어 repo 루트 `.env` 의 `SENTRY_AUTH_TOKEN` 또는 셸 환경변수에 둔다. 로컬 전용이며 커밋하지 않는다.

## 기준과 게이트

- 대상 기준은 `criteria.json` 의 `check`, 한도는 `run`, 검증 한도는 `verify` 에서 고친다.
- 게이트는 `scripts/sentry-autofix/verify.mjs` 헤더에 순서와 의미가 적혀 있다. 요약하면 회귀 테스트의 red-green, 정적 검사와 전체 테스트, 테스트 무결성, 변경 크기다.

## 실행 시간과 기준 브랜치

- 전체 verify는 수 분 걸린다. 에이전트는 백그라운드로 돌리고 끝날 때까지 상태를 확인한다.
- 다른 브랜치 위에 쌓은 PR은 diff 기준을 부모 브랜치로 덮어써야 크기 게이트가 정확하다(CLI 인자 또는 환경변수, 자세한 것은 스크립트 헤더). main이 아닌 base의 PR은 PR 제목 린트와 CI를 받지 못하므로 base 머지 후 retarget 한다.

## 회귀 테스트 원칙

회귀 테스트는 리팩터링에 살아남아야 한다. 에러 유무가 아니라 사용자 시나리오와 사용자에게 보이는 결과를 검증한다. 세부 규칙은 스킬의 해당 단계를 따른다. verify의 Test quality 행은 호출/로깅 단언 의심 패턴을 경고로만 알려주며, 오너가 PR에서 검토한다.

## 승인 규칙

- PR은 항상 draft. 머지는 오너만 한다.
- 워크플로 파일과 의존성은 건드리지 않는다.

## 롤백

PR을 revert 하고 `fix/sentry-*` 브랜치를 삭제한다. 머지 전이면 draft PR을 닫고 브랜치만 지운다.

## 주간 점검

- 열린 autofix PR이 쌓이지 않았는지, 닫힌 PR의 사유가 반복되는지 본다.
- 판정 기준이 너무 느슨하거나 빡빡하지 않은지 `criteria.json` 을 조정한다.
- 사용하는 도구의 요금제와 한도가 바뀌었는지는 실행 시점에 직접 확인한다.

## 주간 루틴

주 1회, 약 20분이다. 이 문서는 절차만 적고 자동으로 돌리지 않는다. 에이전트는 준비하고 오너가 결정한다.

- [ ] 최근 7일 production 신규 이슈를 본다. 이슈마다 결함, 도메인 실패, 환경 실패로 나눈다. (에이전트가 목록과 분류 초안을 만들고 오너가 확정한다.)
  - 결함은 Autofix 흐름으로 보낸다. 대상 여부는 `criteria.json` 의 `check` 가 가린다.
  - 도메인 실패와 환경 실패는 전송을 멈추거나 ignore 한다. (오너가 결정한다.)
- [ ] 개발 환경 이벤트가 0인지 본다. 0이 아니면 환경 설정이 깨진 것이다. (에이전트가 조회하고 오너가 원인을 정한다.)
- [ ] 청크 로드 이슈(WV)가 늘고 있지 않은지 본다. 늘면 배포 직후 캐시 문제인지 먼저 따진다. (오너)
- [ ] 이번 주 울린 알림이 각각 조치할 만했는지 본다. 조치할 수 없는 알림은 규칙을 고친다. (오너)
- [ ] 새 릴리스에 커밋과 배포가 붙어 있는지 본다. 세부는 "릴리스 이름과 배포 연결" 절의 "배포 후 확인" 을 따른다. (에이전트가 조회하고 오너가 확인한다.)

## 릴리스 이름과 배포 연결

- 릴리스 이름은 `web@<커밋 SHA 7자>` 하나다. `apps/web/src/shared/utils/sentryRelease.ts` 가 유일한 계산처이고, Sentry 플러그인과 SDK(`VITE_SENTRY_RELEASE`)가 같은 값을 쓴다.
- CI는 배포 중인 커밋(`github.sha`)을 쓰고, 로컬은 git HEAD로 대신한다. 둘 다 없으면 릴리스를 설정하지 않는다.
- `main` 배포 빌드에서만 토큰(`SENTRY_AUTH_TOKEN`)이 주어져 릴리스 생성, 소스맵 업로드, 커밋 연결, 배포 기록(production)이 일어난다. 토큰이 없는 빌드(로컬, PR)는 업로드 없이 이름만 번들에 넣는다.
- 릴리스 파이프라인(릴리스 생성, 업로드, 커밋 연결, 완료 처리, 배포 기록)이 실패해도 빌드와 배포는 계속된다. 실패는 빌드 로그에 `[sentry]` 경고로만 남는다.
- 업로드 대상은 `dist/assets` 의 번들과 `.map` 이다. `urlPrefix` 가 `~/assets` 라서 배포 URL과 이름이 맞는다.
- 공개 `.map` 파일은 그대로 배포한다. 제거 여부는 업로드가 안정적임을 확인한 뒤 따로 정한다.
- 옛 이름(6.33.x)과 release가 없는 이벤트는 구 번들을 쥔 열린 탭에서 한동안 같이 들어온다.

### 배포 후 확인

- Releases에 `web@<sha>` 가 있고 커밋과 배포(production)가 붙어 있다.
- 프로젝트 설정의 Source Maps 목록이 비어 있지 않다.
- 배포 후 새로 들어온 이벤트가 그 release를 달고 있다.
- 하나라도 어긋나면 배포 빌드 로그의 `[sentry]` 경고부터 본다. 토큰 권한 부족이 첫 의심 대상이다.
