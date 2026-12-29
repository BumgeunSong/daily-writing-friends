# 지표 정의

지표 4개의 정의와 기준 SQL을 한곳에 둔다. 정의는 각 SQL 파일 맨 위 주석에도 있다. 둘이 다르면 SQL이 맞다.

## 지표

| 지표 | 한 줄 정의 | SQL |
|---|---|---|
| 다음 기수 재신청률 | 직전 기수 쓰기 권한자 중 다음 기수 쓰기 권한 보유 비율 | [reapply_rate.sql](../scripts/analytics/metrics/reapply_rate.sql) |
| 비회원 신청 전환율 | 기수 시작 전 30일 안에 가입한 사용자 중 그 기수 쓰기 권한을 받은 비율. 근사값이다 | [guest_application_conversion.sql](../scripts/analytics/metrics/guest_application_conversion.sql) |
| 5일 이상 연속 작성자 수 | 기수 시작 후 0~14일에 KST 날짜 기준 5일 이상 연속 글을 쓴 사용자 수 | [writers_streak5.sql](../scripts/analytics/metrics/writers_streak5.sql) |
| 하루 평균 댓글 수 | 기수 시작 후 0~14일 구간 댓글 수를 경과 일수로 나눈 값 | [avg_daily_comments.sql](../scripts/analytics/metrics/avg_daily_comments.sql) |

비회원 신청 전환율의 진짜 값(방문, 가입, 신청 제출)은 PostHog 이벤트로만 나온다. DB에는 신청 이력이 남지 않는다. `board_waiting_users` 행은 승인이나 거절 때 지워진다.

## 용어

- 신규: 대상 기수 시작 전 30일 안에 가입한 사용자(`users.created_at` 기준). 이전 기수 권한은 보지 않는다.
- 첫 글: 사용자가 쓴 글 중 `posts.created_at`이 가장 이른 글. 지표 4개 중 어느 것도 쓰지 않는다.

## 비교 규칙

- 기수끼리는 같은 구간으로 비교한다. 기수 시작 후 0~14일이다. KST 날짜로 day 0은 `boards.first_day`가 속한 날이다.
- 진행 중인 기수와 끝난 기수를 통째로 비교하지 않는다.
- 날짜는 모두 KST(`Asia/Seoul`)로 자른다.
- 기수 번호는 SQL 맨 위 `params` CTE에서 바꾼다. 사용자 ID는 SQL에 쓰지 않는다. 기수당 보드 하나가 전제이고 0기와 9기만 예외다.
- 글과 댓글은 공개 범위(`posts.visibility`)로 거르지 않는다. 대댓글(`replies`)은 댓글 수에 넣지 않는다.
- `reviews.board_id`는 리뷰가 평가한 기수가 아니라 신청한 다음 기수 보드다. 기존 회원 신청 폼(`/join/form/active-user`) 제출 시 채워진다. 기수별 리뷰를 셀 때 기수는 `board_id`의 기수 - 1로 매핑한다.
- `reviews.will_continue`는 고정값이 아니라 폼에서 고른 값이다. 기본 선택이 `yes`라서 건드리지 않으면 `true`다.

## 이벤트

이벤트 이름과 속성은 표로 복사하지 않는다. 코드가 출처다.

- 공통 클라이언트: `apps/web/src/shared/lib/analytics.ts`
- 신청 퍼널 이벤트: `apps/web/src/shared/lib/joinFunnelAnalytics.ts`

## 개인정보

- PostHog에는 `users.id`(UUID)만 보낸다. 이름, 이메일, 닉네임은 보내지 않는다.
- 쿼리 결과와 사용자 ID는 커밋하지 않는다. 이 저장소는 public이다.
