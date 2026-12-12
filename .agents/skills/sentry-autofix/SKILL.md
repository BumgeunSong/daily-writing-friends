---
name: sentry-autofix
description: Use when the owner asks to fix a Sentry issue by short ID ("DAILY-WRITING-FRIENDS-S0 고쳐줘", "sentry 이슈 고쳐줘", "autofix"). Manual procedure - deterministic pre-check, minimal fix with a failing regression test first, script-run verification gates, then a DRAFT PR only if every gate passes.
---

# Sentry Autofix

사람용 운영 문서는 `docs/ops/quality-loop.md`. 이 문서는 워커가 따르는 절차만 담는다.

## Principles

- 실행 시점에 남은 예산과 한도를 직접 확인한다. 부족해 보이면 멈추고 보고한다.
- 결정적인 일은 스크립트가 한다. LLM은 읽기, 판단, 수정에만 쓴다.
- 한도 수치는 `scripts/sentry-autofix/criteria.json` 의 `run` 이 유일한 출처다. 이 문서에 숫자를 적지 않는다.

## Hard limits

- 이슈 수, 턴 수, 동시에 열 수 있는 autofix PR 수는 `criteria.json` 의 `run` 을 따른다. 열린 `fix/sentry-*` 브랜치 PR을 조회해 한도를 확인하고, 넘으면 중단하고 보고한다.
- 같은 이슈 ID로 이미 PR(열림/머지 모두)이 있으면 만들지 않는다.
- PR은 항상 draft. 머지는 오너가 한다.
- CI/워크플로 파일과 의존성(`package.json`, lockfile)은 수정하지 않는다.
- 토큰, 시크릿을 출력하거나 커밋하지 않는다. `.env` 내용을 출력하지 않는다.
- Seer와 외부 LLM API는 쓰지 않는다.

## Procedure

1. **사전 판정.** `node scripts/sentry-autofix/check-issue.mjs <SHORT-ID>` 를 실행한다.
   - FAIL이면 실패한 기준과 값을 보고하고 멈춘다.
   - 토큰 관련 오류면 메시지를 그대로 전달하고 멈춘다.
2. **필요한 파일만 읽는다.** 출력의 `topInAppFrames` 파일만 연다. `../../src/x` 는 `apps/web/src/x` 다.
3. **근본 원인을 근거와 함께 쓴다.** 프레임, breadcrumbs, 코드 줄을 인용한다. 모호하면 "추가 확인 필요"라고 쓰고, 확인할 replay/로그를 나열한 뒤 멈춘다. 추측으로 고치지 않는다.
4. **실패하는 회귀 테스트부터 쓴다.** 새 테스트 파일만 프로젝트 테스트 러너로 돌려 수정 전 실패를 확인한다. 테스트 작성 규칙은 `testing` 스킬을 따른다. 기존 테스트를 지우거나 약화하지 않는다.
5. **최소 수정.** 원인 한 곳만 고친다. 리팩터링과 무관한 정리를 섞지 않는다. 크기 한도는 verify 게이트가 판정한다.
6. **게이트 실행.** repo 루트에서 `node scripts/sentry-autofix/verify.mjs <새 회귀 테스트 경로>...` 를 실행한다. 출력 표가 PR 검증 표다. 첫 실패에서 멈춘다.
7. **전부 통과했을 때만 PR.**
   - 브랜치: `fix/sentry-<issue-id>-<short-desc>` (issue-id는 소문자 short ID).
   - 커밋은 `commit` 스킬 규칙을 따른다. 푸시 후 draft PR을 만든다. 제목은 PR 제목 린트 규칙(`.github/workflows/lint-pr-title.yml`)을 따른다.
   - 본문: Sentry 이슈 링크, 근본 원인, 변경 요약, 영향 범위, verify 표, 회귀 테스트 추가 여부(yes/no).
8. **게이트 실패 시 PR 없음.** 변경을 커밋하지 않고 실패한 게이트, 로그 요약, 원인 가설, 다음 후보를 분석 노트로 출력한다.

## Output

- 성공: PR URL 한 줄과 verify 표.
- 중단(판정 FAIL, 모호, 한도 초과, 게이트 실패): 사유와 근거만 짧게.
