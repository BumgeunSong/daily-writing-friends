# QA 체계

PR이 머지 전에 구현 worker와 독립된 verifier에게 검증받고, 실패하면 구조화한 feedback이 구현 worker에게 돌아가는 루프다. 본문 양식과 판정 규칙은 [PR 검증 법](./pr-verification-law.md), 컨벤션 규칙은 [에러 핸들링](./ERROR_HANDLING.md)이 정한다. 이 문서는 누가 언제 무엇을 하는지만 정한다.

첫 버전은 섀도 모드다. 루프는 결과를 표시하고 머지를 막지 않는다.

## 역할

- 모니터링봇은 QA가 필요한 PR을 감지해 QA봇에 넘긴다. 검증하지 않는다.
- QA봇은 넘겨받은 PR마다 verifier worker를 띄운다. 검증하지 않는다.
- verifier worker는 로컬에서 검증하고 본문 `## 증적` 표를 채운다. 코드를 고치지 않는다.
- 구현 worker는 PR을 열고 ready to merge까지 소유한다. 검증하지 않는다.
- owner는 3회 안에 풀리지 않은 PR과 머지를 결정한다.

역할을 가르는 이유는 구현자가 자기 코드를 검증하면 자기가 놓친 것을 다시 놓치기 때문이다. 감지, 전달, 검증을 각각 단일 책임으로 두면 한 단계를 바꿔도 나머지가 영향받지 않는다.

## 감지와 재검증

### 선택한 방식

구현 worker가 PR을 열거나 push한 직후 모니터링봇에 직접 handoff로 PR 번호와 head SHA를 알린다. 모니터링봇은 알림을 받으면 판정하고 QA봇에 한 번 넘긴다.

GitHub 이벤트(`github.pr_pushed`)에 기대지 않는 이유는 Orca가 owner 계정이 만든 PR의 `pr_pushed`를 봇에 보내지 않기 때문이다. 구현 worker도 owner 계정으로 push하므로 재검증 신호가 오지 않는다. `pr_opened`도 `from=me` 규칙을 걸어야 받는다. 그래서 이벤트 대신 worker의 알림을 신호로 쓴다.

### 흐름

- 구현 worker
  - PR을 열거나 push한 직후 모니터링봇에 PR 번호와 head SHA를 보낸다.
- 모니터링봇
  - 알림을 받으면 5분 안정화를 건너뛴다. 알림이 최종 push라는 뜻이기 때문이다.
  - 판정을 worker에게 맡긴다(아래 참고). `needsQa`가 false이면 끝낸다.
  - true이면 QA봇에 PR 번호와 SHA를 한 번 넘긴다.
  - 같은 PR을 같은 SHA로 두 번 넘기지 않는다. 중복 알림이 와도 verifier가 이중으로 뜨지 않게 하기 위해서다.

### 판정은 worker에게 맡긴다

모니터링봇은 repo 체크아웃이 없어 `qa-gate.mjs`를 직접 못 돌린다. 그래서 `decide`와 `settled`를 worker에게 시킨다. 판정은 `classify`를 재사용하므로 법과 어긋나지 않는다.

- 대가는 PR마다 worker 비용이 드는 것이다.
- 비용이 문제되면 판정을 GitHub Actions로 옮기는 안을 후속으로 검토한다.

### 약점

- worker가 알림을 빼먹으면 재검증이 돌지 않는다. 신호가 결정적이지 않다.
- 얼마나 빠지는지 측정해 보완한다. 방법은 미정이다.

### 규칙

- 이미 verifier가 도는 PR에 새 SHA가 오면 같은 흐름을 다시 탄다. 재검증은 이 경로가 만든다.
- 구현 worker가 알림을 보내는 의무는 아래 구현 worker 규칙에 있다. 신호의 출처가 worker 하나라 규칙으로 못 박아야 한다.

### 네이티브 OS 변경도 대상이다

`needsQa` 판정은 변경 파일 경로에 더해 PR diff를 읽는다. diff에서 네이티브 OS API 사용이 나오면 UI 변경이 없어도 QA 대상이다. verifier는 이때 모바일 시나리오까지 돌린다. 이유는 경로만으로는 파일 선택기 같은 OS 연동 변경을 로직 변경으로 보고 모바일을 건너뛰기 때문이다. 기준은 [PR 검증 법](./pr-verification-law.md)에 있다.

기준 목록은 완벽하지 않으므로 두 층이다. 목록에 걸리면 모바일 증적이 필수다(결정적). 목록에 안 걸려도 verifier가 변경을 보고 OS 기능이 얽혔다고 판단하면 모바일 검증을 하고, 표의 검증 환경 칸을 `재량 판단: <이유 한 줄>`로 시작한다. 판정기는 이 행을 표시만 한다. 이때 verifier는 `judge-criteria` 라벨의 "기준 보강" 이슈를 연다. 그 이슈가 다음 목록 개정의 입력이다. 형식과 중복 처리는 법 문서의 재량 판단 절이 정한다.

diff를 받지 못한 PR은 `decide`가 `nativeOsChecked: false`를 돌려준다. 이때 목록 판정이 빠진 것이므로 `needsQa`가 false여도 네이티브 OS 변경을 놓쳤을 수 있다.

## 검증과 feedback

verifier 절차는 [pr-verifier 스킬](../.agents/skills/pr-verifier/SKILL.md)이 정한다.

- 통과하면 본문 `## 증적` 표와 컨벤션 판정표를 채우고 끝낸다.
- 실패하면 PR에 마커 `<!-- qa-feedback -->`가 붙은 코멘트를 남기고 같은 내용을 구현 worker에게 직접 보낸다. 마커 코멘트 수가 수정 루프 횟수의 단일 출처다. 별도 카운터가 없어 봇이 재시작돼도 횟수가 유지된다.
- 구현 worker가 고쳐 push하고 모니터링봇에 알리면 감지 단계가 다시 돈다.

구현 worker의 주소는 PR 본문 맨 끝 주석 `<!-- impl-worker: <주소> -->`에서 읽는다. PR을 연 worker가 자기 주소를 적는다. verifier가 사람에게 되묻지 않고 feedback을 보내려면 주소가 PR 안에 있어야 한다.

## 구현 worker 규칙

- PR을 연 worker가 ready to merge까지 소유한다. 다른 worker로 넘기지 않는다.
- PR 본문 맨 끝에 `<!-- impl-worker: <주소> -->`를 둔다.
- feedback을 받으면 위반 항목만 고쳐 push한다. 이유를 따지지 않고 재현 단계로 확인한 뒤 고친다. 동의할 수 없으면 코멘트로 근거를 남기고 owner에게 올린다.
- PR을 열거나 push한 직후 모니터링봇에 PR 번호와 head SHA를 알린다. 알림이 재검증의 유일한 시작점이다.
- 고친 뒤 verifier를 직접 부르지 않는다. 모니터링봇을 거친다.

## 3회 상한과 에스컬레이션

`qa-gate.mjs attempts <PR>`의 `escalate`가 true이면, 곧 마커 코멘트가 3개 이상이고 최신 검증이 여전히 실패이면 verifier는 feedback을 보내지 않고 owner에게 올린다.

- 올리는 방법: bot item에 needs-you를 건다. owner가 보는 에스컬레이션 신호는 이 하나다. worktree unread는 쓰지 않는다. 신호가 둘이면 owner가 어느 쪽을 봐야 하는지 흐려지기 때문이다.
- 한 줄에는 마지막 feedback의 위반 규칙과 막힌 이유를 담는다. 예: `규칙 4 위반이 3회 반복. 쿼리를 변수에 담아 나중에 await해 린트가 못 잡음`.
- 올린 뒤에는 구현 worker와 verifier 모두 해당 PR을 더 돌리지 않는다. owner가 풀어 주면 다시 시작한다.

상한을 두는 이유는 같은 실패가 반복될 때 루프가 비용만 쓰기 때문이다. 3회 안에 안 풀리는 문제는 규칙이나 요구가 틀렸을 가능성이 높아 사람이 봐야 한다.

## 봇의 현재 역할

SOUL.md 원본은 각 봇 폴더에 있다. 여기에는 역할 요약만 둔다. 원본이 바뀌면 원본이 맞다.

- 모니터링봇
  - 구현 worker의 알림을 받아 판정을 worker에게 시키고, 대상이면 QA봇에 PR 번호와 SHA를 한 번 넘긴다.
  - 코드를 읽거나 검증하지 않는다. PR에 코멘트를 달지 않는다.
  - 면제 PR에는 아무 말도 하지 않는다. 넘긴 PR만 한 줄로 보고한다.
- QA봇
  - 재량으로 모바일 검증을 한 verifier는 `judge-criteria` 이슈를 연다. 본문 표기 `재량 판단: <이유>`와 이슈 규칙은 법 문서의 재량 판단 절을 따른다.
  - PR 번호와 SHA를 받으면 verifier worker를 하나 띄운다. 같은 PR에 이미 돌고 있으면 새 SHA로 갈아끼운다.
  - verifier가 3회 상한으로 올리면 owner에게 needs-you를 건다.
  - 직접 검증하지 않는다. 구현 worker를 verifier로 쓰지 않는다. 운영 DB와 운영 서비스에 요청하지 않는다.

### QA봇 권한

DWF repo PR에 한해 verifier가 두 가지를 쓴다.

- PR 본문의 검증 표 갱신
- `<!-- qa-feedback -->` 마커 코멘트

머지, 승인, 코드 수정은 하지 않는다. 이유는 검증자가 판정과 변경을 함께 쥐면 독립성이 무너지기 때문이다. 쓰기 범위를 표와 코멘트로 좁히면 결과를 남기는 데 필요한 만큼만 열린다.
