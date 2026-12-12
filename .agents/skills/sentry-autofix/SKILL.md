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

- 이슈 수, 턴 수, 동시에 열 수 있는 autofix PR 수의 한도는 `criteria.json` 의 `run` 을 따른다.
- PR은 항상 draft. 머지는 오너가 한다.
- CI/워크플로 파일과 의존성(`package.json`, lockfile)은 수정하지 않는다.
- 토큰, 시크릿을 출력하거나 커밋하지 않는다. `.env` 내용을 출력하지 않는다.
- Seer와 외부 LLM API는 쓰지 않는다.

## Procedure

0. **착수 전 확인.** 열려 있는 autofix PR 수가 한도 이내인지, 같은 이슈 ID로 이미 PR(열림/머지 모두)이 있는지 현재 저장소 상태에서 직접 조회한다. 한도를 넘었거나 중복이면 사유를 보고하고 멈춘다.
1. **사전 판정.** `node scripts/sentry-autofix/check-issue.mjs <SHORT-ID>` 를 실행한다.
   - FAIL이면 실패한 기준과 값을 보고하고 멈춘다.
   - 토큰 관련 오류면 메시지를 그대로 전달하고 멈춘다.
2. **필요한 파일만 읽는다.** 출력의 `topInAppFrames` 파일만 연다. `../../src/x` 는 `apps/web/src/x` 다.
3. **근본 원인을 근거와 함께 쓴다.** 프레임, breadcrumbs, 코드 줄을 인용한다. 모호하면 "추가 확인 필요"라고 쓰고, 확인할 replay/로그를 나열한 뒤 멈춘다. 추측으로 고치지 않는다.
4. **사용자 시나리오 회귀 테스트부터 쓴다.** 리팩터링 뒤에도 살아남는 테스트여야 한다. 테스트 작성 방법은 `testing` 스킬을 따른다.
   - "에러가 안 난다"를 단언하지 않는다. 결함이 들어 있는 사용자 시나리오와, 그 뒤 사용자가 보는 결과(화면에 보이는 것, 저장되어 보이는 것)를 단언한다.
   - 시나리오는 Sentry 증거에서 복원한다. 사용자가 무엇을 했고 무엇을 봐야 했는지를 정한다. 볼 필드:
     - route와 URL(어느 화면인가)
     - breadcrumbs: 사용자 동작(click, navigation, input)과 요청 method/status의 순서
     - 이벤트 tags(브라우저, 환경, 릴리스 등 재현 조건)
     - 가능하면 replay
   - 사용자가 상호작용하는 층에서 렌더하고 사용자 같은 이벤트로 구동한다. 목은 시스템 경계(네트워크, Supabase, 스토리지)에만 두고, 현실적인 데이터와 에러를 돌려주는 동작하는 가짜로 만든다. 호출 기록기로 쓰지 않는다.
   - 요청/호출 인자, 로깅, Sentry capture 호출, 내부 호출, 상태 모양, 구현 세부를 단언하지 않는다.
   - 수정 전에 통과하는(green) 테스트는 무효다. 대개 입력 쪽 화면이 이미 보여주는 것을 단언해서 생긴다(예: 이모지 피커에도 같은 이모지가 보인다). 사용자가 쓴 컨트롤이 아니라 그 결과로 생겨야 하는 요소를 단언한다.
   - 경합이나 제약 위반 결함은 DB 제약을 그대로 강제하는 상태 있는 가짜를 네트워크 경계에 둔다. 먼저 공유 MSW 핸들러가 이미 있는지 찾아 재사용하고, 없으면 테스트 옆에 추가한다.
   - 수정 전에 사용자에게 보이는 결과가 틀려서 실패해야 하고, 그 이유는 Sentry 에러와 같은 근본 원인이어야 한다. 새 테스트 파일만 프로젝트 테스트 러너로 돌려 확인한다.
   - 최소한의 목으로 사용자 시나리오를 표현할 수 없으면(로그나 내부 재시도만 바뀌는 경우 등) 약한 테스트를 쓰지 않는다. "추가 확인 필요"로 멈추고 필요한 것(e2e 시나리오, replay 등)을 적어 오너가 정하게 한다.
5. **최소 수정.** 원인 한 곳만 고친다. 리팩터링과 무관한 정리를 섞지 않는다. 크기 한도는 verify 게이트가 판정한다.
6. **게이트 실행.** repo 루트에서 `node scripts/sentry-autofix/verify.mjs <새 회귀 테스트 경로>...` 를 실행한다. 게이트는 red-green(수정 전 실패, 수정 후 통과), 정적 검사와 전체 테스트, 테스트 무결성, 변경 크기 순이며 첫 실패에서 멈춘다. 중간에 테스트 품질 경고 행이 붙지만 실패로 치지 않는다. 출력 표가 PR 검증 표다. 스택 PR이면 diff 기준을 부모 브랜치로 덮어쓴다(방법은 스크립트 헤더).
7. **전부 통과했을 때만 PR.**
   - 브랜치: `fix/sentry-<issue-id>-<short-desc>` (issue-id는 소문자 short ID).
   - 커밋은 `commit` 스킬 규칙을 따른다. 푸시 후 draft PR을 만든다. 제목은 PR 제목 린트 규칙(`.github/workflows/lint-pr-title.yml`)을 따른다.
   - PR 제목 린트와 CI 게이트는 main을 base로 하는 PR에서만 돈다. 스택 PR은 이 검사를 받지 못하며, base가 머지된 뒤 오너가 retarget 한다. 본문에 이 사실을 적는다.
   - 본문: Sentry 이슈 링크, 근본 원인, 변경 요약, 영향 범위, verify 표, 회귀 테스트 추가 여부(yes/no), 그리고 세 줄 매핑 `에러 -> 사용자 시나리오 -> 기대하는 사용자 결과`.
8. **게이트 실패 시 PR 없음.** 변경을 커밋하지 않고 실패한 게이트, 로그 요약, 원인 가설, 다음 후보를 분석 노트로 출력한다.

## Output

- 성공: PR URL 한 줄과 verify 표.
- 중단(판정 FAIL, 모호, 한도 초과, 게이트 실패): 사유와 근거만 짧게.
