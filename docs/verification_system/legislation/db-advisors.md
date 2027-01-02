# DB advisors

마이그레이션을 재생한 DB가 Supabase advisors의 보안 ERROR와 인덱스 없는 FK를 새로 만들지 않는 법을 정한다.

- 상태: 규칙마다 상태 줄에 적는다. `확정`은 게이트가 집행하는 규칙이다.
- 상위 문서: [마스터 플랜](../master-plan.md)
- 형식: [규칙 형식](./rule-format.md)

## 가치와 기준

- 가치: 보안 ERROR와 인덱스 없는 FK는 머지 전에 드러난다.
  - 이유: 마이그레이션은 머지 뒤 운영에 적용된다. 그때 알면 이미 늦다.
- 기준: 로컬 DB의 advisors 결과 중 ERROR와 인덱스 없는 FK는 모두 allowlist에 이유와 함께 있다.

## 확정한 규칙

### allowlist 밖의 ERROR와 인덱스 없는 FK는 막는다

- 상태: 확정
- 규칙: advisors가 내는 ERROR와 `unindexed_foreign_keys`는 allowlist에 있어야 통과한다. WARN과 다른 INFO는 막지 않는다.
  - 이유: ERROR는 노출 사고로 이어진다. 인덱스 없는 FK는 INFO라서 `--fail-on error`만으로는 잡히지 않아 따로 묶는다.
- 규칙: allowlist 항목은 이유가 비어 있으면 실패한다.
  - 이유: 이유 없는 예외는 예외가 아니라 규칙을 끄는 일이다.
- 규칙: allowlist에 있지만 더 이상 나오지 않는 항목은 실패한다.
  - 이유: 고친 뒤 남은 항목은 같은 문제가 다시 생길 때 조용히 통과시킨다.
