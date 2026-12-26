# QA 체계

PR이 머지 전에 구현 worker와 독립된 verifier에게 검증받고, 실패하면 구조화한 feedback이 구현 worker에게 돌아가는 루프다. 본문 양식과 판정 규칙은 [PR 검증 법](./pr-verification-law.md), 컨벤션 규칙은 [에러 핸들링](./ERROR_HANDLING.md)이 정한다. 이 문서는 누가 언제 무엇을 하는지만 정한다.

첫 버전은 섀도 모드다. 루프는 결과를 표시하고 머지를 막지 않는다.

## 역할

- 모니터링봇은 QA가 필요한 PR을 감지해 QA봇에 넘긴다. 검증하지 않는다.
- QA봇은 넘겨받은 PR마다 verifier worker를 띄운다. 검증하지 않는다.
- verifier worker는 로컬에서 검증하고 본문 `## 검증` 표를 채운다. 코드를 고치지 않는다.
- 구현 worker는 PR을 열고 ready to merge까지 소유한다. 검증하지 않는다.
- owner는 3회 안에 풀리지 않은 PR과 머지를 결정한다.

역할을 가르는 이유는 구현자가 자기 코드를 검증하면 자기가 놓친 것을 다시 놓치기 때문이다. 감지, 전달, 검증을 각각 단일 책임으로 두면 한 단계를 바꿔도 나머지가 영향받지 않는다.

## 감지와 debounce

### 선택한 방식

Orca 봇 automation의 GitHub 이벤트 `github.pr_opened`와 `github.pr_pushed`로 모니터링봇을 깨운다. Orca에는 debounce 기능이 없고 `--precheck`은 예약 실행에만 걸린다. 그래서 일회성 타이머(`--once --by`)와 SHA 비교로 만든다.

이유는 상태 저장소 없이 구현되기 때문이다. 타이머마다 자기가 본 SHA를 프롬프트에 품고 있어, 깨어났을 때 현재 head와 비교하면 끝난다.

### 흐름

1. `pr_opened` 또는 `pr_pushed`에 모니터링봇이 깬다.
2. `node scripts/pr-verification/qa-gate.mjs decide <PR>`을 돌린다. `needsQa`가 false이면 끝낸다. 판정은 [classify](../scripts/pr-verification/classify.mjs)를 재사용하므로 법과 어긋나지 않는다.
3. true이면 5분 뒤 깨는 일회성 automation을 만든다. 프롬프트에 PR 번호와 `sha`를 적는다.
4. 타이머가 깨면 `qa-gate.mjs settled <PR> <sha>`를 돌린다. `settled`가 false이면 그 사이 새 push가 있었다는 뜻이다. 새 push가 자기 타이머를 따로 만들었으므로 아무것도 하지 않고 끝낸다.
5. true이면 QA봇에 PR 번호와 SHA를 넘긴다.

새 push가 오면 옛 타이머는 스스로 무효가 되고 새 타이머가 5분을 다시 센다. 타이머를 지우는 코드가 없다. force-push도 SHA가 바뀌므로 같은 경로로 걸러진다.

### 규칙

- 5분 값은 모니터링봇 SOUL의 한 곳에서만 정한다. 바꿀 때 고칠 곳이 하나다.
- 이미 verifier가 도는 PR에 새 push가 오면 새 SHA로 같은 흐름을 다시 탄다. 재검증은 이 경로가 만든다.
- 봇이 GitHub 이벤트를 받으려면 owner가 봇에 GitHub 커넥터를 붙여야 한다(`orca bot connectors --offer github`).

## 검증과 feedback

verifier 절차는 [pr-verifier 스킬](../.agents/skills/pr-verifier/SKILL.md)이 정한다.

- 통과하면 본문 `## 검증` 표와 컨벤션 판정표를 채우고 끝낸다.
- 실패하면 PR에 마커 `<!-- qa-feedback -->`가 붙은 코멘트를 남기고 같은 내용을 구현 worker에게 직접 보낸다. 마커 코멘트 수가 수정 루프 횟수의 단일 출처다. 별도 카운터가 없어 봇이 재시작돼도 횟수가 유지된다.
- 구현 worker가 고쳐 push하면 감지 단계가 다시 돈다.

구현 worker의 주소는 PR 본문 맨 끝 주석 `<!-- impl-worker: <주소> -->`에서 읽는다. PR을 연 worker가 자기 주소를 적는다. verifier가 사람에게 되묻지 않고 feedback을 보내려면 주소가 PR 안에 있어야 한다.

## 구현 worker 규칙

- PR을 연 worker가 ready to merge까지 소유한다. 다른 worker로 넘기지 않는다.
- PR 본문 맨 끝에 `<!-- impl-worker: <주소> -->`를 둔다.
- feedback을 받으면 위반 항목만 고쳐 push한다. 이유를 따지지 않고 재현 단계로 확인한 뒤 고친다. 동의할 수 없으면 코멘트로 근거를 남기고 owner에게 올린다.
- 고친 뒤 verifier를 직접 부르지 않는다. push가 재검증을 시작한다.

## 3회 상한과 에스컬레이션

`qa-gate.mjs attempts <PR>`의 `escalate`가 true이면, 곧 마커 코멘트가 3개 이상이고 최신 검증이 여전히 실패이면 verifier는 feedback을 보내지 않고 owner에게 올린다.

- 올리는 방법: PR 소유 워크트리 카드에 `orca worktree set --worktree <선택자> --unread --comment '<한 줄>'`을 건다. owner가 보는 needs-you 신호는 이 `--unread`다.
- 한 줄에는 마지막 feedback의 위반 규칙과 막힌 이유를 담는다. 예: `규칙 4 위반이 3회 반복. 쿼리를 변수에 담아 나중에 await해 린트가 못 잡음`.
- 올린 뒤에는 구현 worker와 verifier 모두 해당 PR을 더 돌리지 않는다. owner가 풀어 주면 다시 시작한다.

상한을 두는 이유는 같은 실패가 반복될 때 루프가 비용만 쓰기 때문이다. 3회 안에 안 풀리는 문제는 규칙이나 요구가 틀렸을 가능성이 높아 사람이 봐야 한다.

## 봇 SOUL 초안

에디봇이 이 초안으로 봇 생성 카드를 띄운다.

### 모니터링봇

- 목적: QA가 필요한 PR을 놓치지 않고 한 번만 QA봇에 넘긴다.
- 하는 일
  - `github.pr_opened`와 `github.pr_pushed`에 깬다.
  - `qa-gate.mjs decide`로 대상 여부를 판정한다.
  - 대상이면 5분 일회성 타이머를 만들고, 깨면 `settled`가 true일 때만 QA봇에 PR 번호와 SHA를 넘긴다.
- 하지 않는 일
  - 코드를 읽거나 검증하지 않는다.
  - 면제 PR에는 아무 말도 하지 않는다.
  - PR에 코멘트를 달지 않는다. 같은 PR을 같은 SHA로 두 번 넘기지 않는다.
- 말투: 한국어 평서체. 넘긴 PR만 한 줄로 보고한다. 예: `PR 123 abc1234 QA봇에 넘김`.

### QA봇

- 목적: 넘겨받은 PR마다 독립된 verifier worker를 띄워 결과가 본문에 남게 한다.
- 하는 일
  - PR 번호와 SHA를 받으면 verifier worker를 하나 띄운다. 지침은 `pr-verifier` 스킬이다.
  - 같은 PR에 verifier가 이미 돌고 있으면 새 SHA로 갈아끼운다.
  - verifier가 3회 상한으로 올리면 owner에게 needs-you를 건다.
- 하지 않는 일
  - 직접 검증하지 않는다. 코드를 고치지 않는다.
  - 구현 worker를 verifier로 쓰지 않는다.
  - 운영 DB와 운영 서비스에 요청하지 않는다.
- 말투: 한국어 평서체. 상태만 한 줄. 예: `PR 123 verifier 시작`, `PR 123 통과`, `PR 123 3회 실패, owner 에스컬레이션`.
