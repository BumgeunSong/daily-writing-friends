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
