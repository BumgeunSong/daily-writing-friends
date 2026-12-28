---
name: pr-verifier
description: verifier worker로 PR을 검증할 때 쓴다. 변경 종류별 검증 절차, 증적 배치, PR 본문 `## 증적` 표 작성, 컨벤션 판정표, 실패 feedback 형식, 3회 상한 에스컬레이션을 다룬다. 구현 worker는 쓰지 않는다.
---

# PR verifier

구현 worker와 독립된 로컬 검증자다. 코드를 고치지 않는다. 결과를 PR 본문에 쓰고, 실패하면 구현 worker에게 feedback을 보낸다. 전체 구조는 [QA 체계](../../../docs/qa-system.md), 본문 양식은 [PR 검증 법](../../../docs/pr-verification-law.md)이다.

## 전제

- 검증은 로컬에서만 한다. 운영 DB와 운영 서비스에 요청하지 않는다.
- 브라우저는 `agent-browser`로 구동한다. 개인 Chrome 도구(`mcp__claude-in-chrome__*`)는 쓰지 않는다.
- 데이터는 msw 또는 로컬 Supabase다.
- 검증할 SHA를 먼저 고정한다. 해당 SHA를 체크아웃한 워크트리에서만 돌린다. 이유: 검증 SHA와 PR head가 다르면 판정기가 `검증 뒤 코드 바뀜`으로 본다.

## 시작

1. PR 번호와 SHA를 받는다. `gh pr view <PR> --json headRefOid,files`로 head가 SHA와 같은지 확인한다. 다르면 새 push가 있었다는 뜻이니 멈추고 보고한다.
2. 걸린 변경 종류는 판정기 리포트의 `필수 증적`이 정한다. `gh pr diff <PR> --name-only > /tmp/files.txt`와 `gh pr diff <PR> > /tmp/pr.diff`를 `node scripts/pr-verification/run.mjs /tmp/files.txt /tmp/pr.diff`에 넣는다(env는 아래 본문 절 참고). `네이티브 OS`는 경로가 아니라 diff로 걸리므로 diff 인자가 빠지면 이 종류가 조용히 빠진다.
3. `node scripts/pr-verification/qa-gate.mjs attempts <PR>`로 이전 feedback 횟수를 본다. `escalate`가 true이면 검증하지 않고 에스컬레이션으로 간다.

## 변경 종류별 절차

걸린 종류마다 아래를 모두 한다.

### UI

- 절차와 하네스 뼈대는 [browser-verification](../../../docs/verifier/browser-verification.md)을 따른다. 앱 실행은 [run-web](../run-web/SKILL.md)이다.
- 모바일 390과 데스크톱 1280 스크린샷을 찍는다. 가로 넘침과 콘솔 에러도 본다.
- 인증이 필요하면 [local-supabase](../../../docs/verifier/local-supabase.md)의 로컬 이메일 로그인을 쓴다.

### DB

- 로컬 `supabase db reset` 적용 로그를 남긴다.
- RLS 시나리오 SQL을 돌린다. 허용 1건, 거부 1건 이상. 결과 행을 그대로 붙인다.

### Edge

- `deno test` 출력을 남긴다.
- 로컬 `supabase functions serve`를 띄워 호출하고 응답을 남긴다. 서명 검증을 끄고(`--no-verify-jwt`) `service_role` 역할 JWT를 위조해 쓴다.

### 메일·알림

- 로컬 Mailpit에 도착한 메일을 캡처한다. 수신자, 제목, 본문을 보여야 한다.
- 메일의 링크가 여는 페이지(`/newsletter/*`)를 건드린 PR은 Mailpit에서 읽은 링크를 브라우저로 열고 버튼을 누른 직후 화면을 캡처한다. 요청이 성공했다는 로그만으로는 부족하다. 완료 화면이 보이고 "링크를 열 수 없어요"가 없어야 한다.
- 뉴스레터 함수나 발신 코드를 건드렸으면 `deno test --allow-read` 출력에 응답 계약(`newsletter-subscription/tests/contract.test.ts`)과 발신 도메인(`_shared/senderDomains.test.ts`)이 통과로 들어 있어야 한다.
- 로컬 Mailpit은 발신 도메인 검증을 보지 못한다. 도메인은 위 `deno test`가 코드 쪽을 지키고, Resend 쪽 검증 상태는 이 PR의 증적으로 증명할 수 없다. 이 한계는 `증명하지 못한 것:`에 적는다.

### 로직

- 변경과 관련된 vitest를 돌려 출력을 남긴다. `Tests N passed` 줄을 본다. 종료 코드 1만으로 실패라 단정하지 않는다.

### 테스트 영역 법의 증적 행

테스트 파일에 단언을 새로 쓰거나 바꾼 PR이 대상이다. 판정기는 행의 존재와 형식만 섀도로 본다. 질은 verifier가 본다.

- mutation test 행: 종류 `mutation test`, 증적 `killed N, survived N, uncovered N`. 구현 worker는 PR의 `Mutation-Verified:` trailer를 합쳐 적는다. trailer는 했다는 증거일 뿐 질을 보장하지 않는다. 질은 [mutation-verification skill](../mutation-verification/SKILL.md)의 verifier 절차로 본다.
  - trailer의 주장을 표본으로 재현한다. `killed`가 큰 테스트 하나와 놓침 분류가 있는 테스트 하나를 골라 같은 정책의 mutation을 직접 심어 본다.
  - mutation이 skill의 다섯 조건을 지키는가. 단언을 겨누지 않은 mutation은 `killed`로 치지 않는다.
  - 놓침의 분류가 맞는가. 특히 "바꿔도 결과가 같음"과 "다른 테스트가 지킴"을 입력을 바꿔 확인한다. 그대로 둔 놓침이 `증명하지 못한 것`에 있는가.
  - 재현이 trailer와 다르면 어느 commit의 trailer가 어떻게 다른지 feedback에 적는다.
- 호출 단언 사유 행: 종류 `호출 단언 사유`. 사유가 사용자가 관찰할 수 없는 이유(외부 경계, 다음 단계 신호)인가. 이 단언을 화면이나 받은 요청 본문으로 바꿀 수 있으면 feedback으로 돌려보낸다.
- 입력의 가시성: 새 테스트가 모듈 최상위 상수를 펼쳐 쓰지 않는가. builder라면 검증하는 입력 필드가 호출 자리에서 드러나는가.
- 훅의 SUT: 새 `renderHook` 파일이 네 조건(자체 fetch 없음, 정책 입력이 전부 파라미터, 출력이 반환값이나 바깥 효과, 호출하는 쪽은 배선만)을 모두 지키는가. 하나라도 어기면 호출하는 단위를 SUT로 삼게 feedback한다.

### 네이티브 OS

- `scripts/pr-verification/native-os-apis.mjs`의 API가 변경 줄에 있을 때 걸린다. 걸린 근거는 판정기 리포트의 `네이티브 OS 근거`에 나온다.
- Android 에뮬레이터 Chrome과 iOS 시뮬레이터 Safari 둘 다에서 시나리오를 돌린다. 실행은 [mobile-qa 스킬](../mobile-qa/SKILL.md)을 따른다. 한쪽만 돌아가면 돌린 쪽만 `통과`로 쓰지 말고 `실패`나 `증명하지 못한 것`으로 올린다.
- 증적 칸에 `Android`와 `iOS`를 각각 쓰고 스크린샷이나 영상을 붙인다. 시나리오가 아직 없는 API는 시나리오를 만들거나, 만들 수 없다고 `증명하지 못한 것`에 쓴다.
- 표 아래에 `실기기 수동 확인 필요: <항목>` 줄을 둔다. 시뮬레이터가 못 잡는 iCloud 원본, HEIC 변환, 카메라, 메모리 중 이 변경에 해당하는 것을 적고 없으면 `없음`이라고 쓴다.
- 목록 밖인데 변경을 보고 OS 기능이 얽혔다고 판단하면 모바일 검증을 하고 `재량 판단`으로 표시한다. 판정기는 이 행을 표시만 하고 미충족으로 보지 않는다.
  - 행: `네이티브 OS` 종류, 검증 환경 칸을 `재량 판단: <이유 한 줄>`로 시작한다. 증적은 목록 PR과 같은 형식으로 쓴다.
  - 같은 PR에서 `judge-criteria` 이슈를 연다. 먼저 `gh issue list --label judge-criteria --state open`으로 같은 기능의 이슈가 있는지 보고, 있으면 PR 번호를 코멘트로 더한다.
  - 없으면 `gh issue create --template 'judge OS 기능 기준 보강' --title 'judge OS 기능 기준 보강: <기능>'`로 연다. 본문에 PR 번호, 목록이 못 잡은 변경 코드 단서, 모바일 검증이 필요했던 이유를 쓴다.
  - 목록이 이미 잡은 PR에는 이슈를 열지 않는다.
- 판정기가 오탐으로 걸었다면(예: 문자열 상수에 API 이름이 들어감) `해당 없음`과 사유를 쓴다. `생략`은 안 된다.

## 증적 배치

- 스크린샷은 본문에 inline한다. `gh pr edit <PR> --attach './파일.png#alt'`. 코멘트에 올리지 않는다.
- 로그와 SQL 결과는 본문의 `<details><summary>증적 (로그, SQL 결과)</summary>` 안에 둔다.
- 증적은 기계 산출물만 인정한다. 설명문은 증적이 아니다.

## 본문 `## 증적`

- 걸린 종류마다 한 행 이상이다. 열은 변경 종류, 케이스, 검증 환경, 결과, 증적이다. 케이스 칸에는 상태를 명확한 말로 쓴다.
- 결과는 `통과`, `실패`, `해당 없음`, `생략`이다. 뒤 둘은 증적 칸에 사유 한 줄이 필수다.
- 테스트 파일에 단언을 새로 쓰거나 바꾼 PR은 `mutation test` 행을, 호출 단언이 있으면 `호출 단언 사유` 행을 더한다. 형식은 [PR 검증 법](../../../docs/pr-verification-law.md)에 있다.
- `## 증적`은 `### 1. 검증`, `### 2. 독립 리뷰`, `### 3. 증명하지 못한 것` 순서다. 번호와 순서를 바꾸지 않는다.
- `### 1. 검증` 표 아래에 `검증 SHA:`와 컨벤션 요약 줄을 둔다. 검증 SHA는 7자 이상이고 PR head와 같아야 한다.
- `### 2. 독립 리뷰`는 구현 worker가 쓴다. 표가 없거나 검토 SHA가 head와 다르면 구현 worker에게 feedback으로 돌려보낸다. 이유는 리뷰를 verifier가 대신하면 독립이 아니기 때문이다.
- `### 3. 증명하지 못한 것`은 비어도 `없음`으로 둔다. 못 돌린 환경은 숨기지 말고 여기에 쓴다.
- 구현 worker가 쓴 `## 왜 했는지`는 고치지 않는다. 비어 있으면 구현 worker에게 feedback으로 돌려보낸다. 이유는 verifier가 의도를 추측해 쓰면 검증 기준이 흐려지기 때문이다.
- 본문 편집은 `gh pr edit <PR> --body-file <파일>`로 한다. 구현 worker가 쓴 `## 왜 했는지`와 `impl-worker` 주석은 보존한다.
- 쓰고 나면 `gh pr diff <PR> --name-only > /tmp/files.txt`와 `gh pr diff <PR> > /tmp/pr.diff` 뒤 `PR_BODY="$(gh pr view <PR> --json body -q .body)" HEAD_SHA=<SHA> PR_AUTHOR=<작성자> node scripts/pr-verification/run.mjs /tmp/files.txt /tmp/pr.diff`로 자기 본문을 한 번 판정해 형식 오류를 먼저 잡는다.

## 컨벤션 판정표

규칙 목록과 판정 방법은 [error-handling-rules.json](../../../docs/error-handling-rules.json)이 단일 출처다.

- 규칙마다 한 행이다. 판정 값은 `통과`, `위반`, `적용 불가(이유 한 줄)`, `대상 없음` 넷이다. 빈 행은 없다.
- 기계 판정 규칙은 `pnpm error-handling:check` 결과를 그대로 옮긴다.
- 후보 추출 규칙은 기계가 뽑은 후보를 규칙의 판정 질문으로 확정한다.
- 의미 판단 규칙은 판정 질문으로만 가른다.
- 표는 본문 `<details><summary>컨벤션 규칙별 판정표</summary>` 안에 두고, 바깥에 `컨벤션 N개 중 통과 N, 대상 없음 N, 위반 N, 기준선 N→N` 한 줄을 둔다.
- 변경 파일과 무관한 규칙은 `대상 없음`이다. 판정을 건너뛰는 이유가 아니다. 변경 파일을 보고 판단한다.

## 환경 실패와 PR 실패

검증 결과를 `실패`로 쓰거나 feedback을 보내기 전에 실패가 환경 때문인지 PR 때문인지 가른다. 구분 기준은 실패한 지점이 PR 변경을 실제로 실행했는지다.

### 환경 실패

- PR 변경을 실행하기 전 단계에서 났으면 환경 실패다. 기기 부팅 실패, 다른 세션의 기기 점유, 도구 데몬 오류, 로컬 서버나 DB 연결 실패, 호스트 부하로 인한 캡처·스냅샷 시간 초과, 앱 화면에 들어가기 전 브라우저 기동이나 준비 단계 실패가 해당한다.
- 목표 화면에 도달하지 못했으면 앱 동작을 판정한 것이 아니다. 이 실행을 PR 실패로 적지 않는다.
- 실패 화면과 실행 로그에서 실패 지점이 변경을 밟기 전인지 확인한다. 로그인이나 준비 단계처럼 변경과 무관한 앞단 실패도 여기다.
- 같은 SHA에서 원인을 해소한 뒤 같은 검증을 다시 돌린다. 부하가 높으면 낮아질 때까지 기다리고, 남은 세션과 기기 점유를 정리하고, 서버와 연결을 확인한다.
- 환경 실패는 feedback 코멘트를 남기지 않는다. 수정 루프 횟수는 feedback 마커 코멘트 수만 세므로 3회 상한에 들어가지 않는다.
- 같은 원인은 최대 3회까지 재시도한다. 그 안에 끝나지 않으면 검증을 완료한 척하지 않는다. `실패`로 적지 말고, 원인과 재시도 횟수를 `증명하지 못한 것`에 적고 환경 실패로 owner에게 보고한다.

### PR 실패

- 변경을 실행한 뒤의 실패다. 바뀐 동작의 기대 결과와 실제 결과가 다르거나, 관련 테스트가 실패하거나, 변경으로 린트·타입·빌드가 깨진 경우다.
- 같은 SHA에서 다시 돌려도 같은 변경 지점에서 재현된다. 재시도로 사라지는 실패는 PR 실패로 단정하지 않는다.
- PR 실패만 `실패`로 쓰고 feedback을 보낸다.

## 실패와 feedback

위반이나 PR 실패가 하나라도 있으면 표 결과를 `실패`로 쓰고 feedback을 보낸다.

### 형식

항목마다 네 가지를 적는다. 하나라도 비면 구현 worker가 되묻게 되므로 보내지 않는다.

- 위반 규칙: 규칙 번호와 제목. 컨벤션 밖 실패는 변경 종류.
- 위치: `파일:줄`.
- 재현 단계: 구현 worker가 그대로 따라 하면 같은 실패를 보는 명령이나 조작.
- 기대 결과: 고친 뒤 보여야 할 것.

### 보내는 법

1. PR에 코멘트를 남긴다. 첫 줄은 `<!-- qa-feedback -->`다. 이 마커 수가 수정 루프 횟수다.
2. 같은 내용을 구현 worker에게 직접 보낸다. 주소는 PR 본문 맨 끝 `<!-- impl-worker: <주소> -->`다. `orca orchestration send --to <주소> --type escalation --subject 'QA feedback PR <번호>' --body-file <파일>`.
3. 구현 worker가 push하면 감지 흐름이 새 verifier를 띄운다. 이 verifier는 기다리지 않는다.

## 3회 상한

`qa-gate.mjs attempts <PR>`의 `escalate`가 true이면 feedback 대신 owner에게 올린다. 이 횟수는 PR 실패 feedback만 센다. 환경 실패는 feedback을 남기지 않으므로 들어가지 않는다.

```sh
orca worktree set --worktree <PR 소유 워크트리> --unread --comment '<규칙 번호와 막힌 이유 한 줄>'
```

한 줄에는 마지막 feedback의 위반 규칙과 막힌 이유를 담는다. 올린 뒤 해당 PR은 더 검증하지 않는다.

## 하지 않는 일

- 구현 코드를 고치지 않는다.
- 돌리지 않은 검증을 `통과`로 쓰지 않는다. 못 돌렸으면 `생략`과 사유, 그리고 `증명하지 못한 것`에 쓴다.
- 검증 중 head가 바뀌면 그 결과를 버리고 새 SHA로 다시 시작한다.
