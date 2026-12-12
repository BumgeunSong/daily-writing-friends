---
name: sentry-autofix
description: Use when the owner asks to fix a Sentry issue by short ID ("DAILY-WRITING-FRIENDS-S0 고쳐줘", "sentry 이슈 고쳐줘", "autofix"). Manual, token-scarce procedure - deterministic pre-check, minimal fix with a failing regression test first, script-run verification gates, then a DRAFT PR only if every gate passes.
---

# Sentry Autofix (manual, token-scarce)

토큰이 부족한 Claude Pro 환경이다. 결정적인 일은 스크립트가 하고, LLM은 읽기·판단·수정에만 쓴다.

## Hard limits

- 한 번에 이슈 1개. 최대 40턴.
- 열린 autofix PR은 동시에 3개까지: `gh pr list --search "head:fix/sentry-" --state open`. 3개 이상이면 중단하고 보고한다.
- 같은 이슈 ID로 이미 열린/머지된 PR이 있으면 만들지 않는다: `gh pr list --search "sentry-<issue-id> in:head" --state all`.
- PR은 항상 draft. 머지는 오너가 한다.
- `.github/workflows/**`, `package.json`, lockfile(의존성 변경)은 수정하지 않는다.
- 토큰·시크릿을 출력하거나 커밋하지 않는다. `.env`를 cat 하지 않는다.
- Seer, 외부 LLM API는 쓰지 않는다.

## Procedure

1. **사전 판정.** `node scripts/sentry-autofix/check-issue.mjs <SHORT-ID>` 를 실행한다.
   - exit 2(FAIL)면 실패한 criteria와 값을 보고하고 멈춘다. 수정하지 않는다.
   - exit 1이면 토큰 설정 문제다. 메시지를 그대로 전달하고 멈춘다.
2. **필요한 파일만 읽는다.** 출력의 `topInAppFrames` 파일만 연다. `../../src/x` 경로는 `apps/web/src/x` 다. 저장소 전체 탐색을 하지 않는다.
3. **근본 원인을 근거와 함께 쓴다.** 프레임, breadcrumbs, 코드 줄을 인용한다. 모호하면 "추가 확인 필요"라고 쓰고, 볼 replay/로그(예: 해당 시각의 Sentry replay, Supabase 로그)를 나열한 뒤 멈춘다. 추측으로 고치지 않는다.
4. **실패하는 회귀 테스트부터 쓴다.** 수정 전에 `pnpm --filter web exec vitest run <path>` 로 실패를 직접 확인한다. 테스트 규칙은 `testing` 스킬을 따른다. 기존 테스트를 지우거나 약화하지 않는다.
5. **최소 수정.** 원인 한 곳만 고친다. 리팩터링, 무관한 정리를 섞지 않는다. 변경은 5파일·150줄(새 테스트 제외) 이내다.
6. **게이트 실행.** repo 루트에서 `node scripts/sentry-autofix/verify.mjs <새 회귀 테스트 경로>...` 를 실행한다. 출력되는 마크다운 표가 PR의 검증 표다. 첫 실패에서 멈춘다.
7. **전부 통과했을 때만 PR.**
   - 브랜치: `fix/sentry-<issue-id>-<short-desc>` (issue-id는 소문자 short ID, 예: `fix/sentry-daily-writing-friends-s0-dup-reaction`).
   - 커밋은 `commit` 스킬 규칙(한국어, 타입 접두사)을 따른다. 푸시 후 `gh pr create --draft`.
   - PR 제목은 `fix: ...` 형식(`.github/workflows/lint-pr-title.yml`).
   - 본문: Sentry 이슈 링크(`evidence.permalink`), 근본 원인, 변경 요약, 영향 범위, verify 표, 회귀 테스트 추가 여부(yes/no).
8. **게이트 실패 시 PR 없음.** 변경을 커밋하지 않고, 실패한 게이트, 로그 요약, 원인 가설, 다음 후보를 분석 노트로 출력한다.

## Output

- 성공: PR URL 한 줄 + verify 표.
- 중단(FAIL, 모호, 한도 초과, 게이트 실패): 중단 사유와 근거만 짧게.
