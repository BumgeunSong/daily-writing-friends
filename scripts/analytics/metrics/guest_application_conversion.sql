-- 지표: 비회원 신청 전환율 (DB로 정의 가능한 근사값)
-- 정의: 대상 기수 시작 전 params.lookback_days일 안에 가입한 신규 사용자 중 대상 기수 쓰기 권한을 받은 비율.
-- 분자: 위 신규 사용자 중 대상 기수 permission = 'write'인 사람 수.
-- 분모: 위 신규 사용자 수.
-- 신규: users.created_at이 [기수 first_day - lookback_days, 기수 first_day) 안인 사용자. 이전 기수 권한은 보지 않는다.
--   이전 서비스에서 옮긴 계정은 created_at이 옛 시점일 수 있어 신규에서 빠질 수 있다.
-- 첫 글: 쓰지 않는다.
-- KST 규칙: boards.first_day가 KST 자정이라 timestamptz 그대로 비교한다.
-- 한계: 진짜 비회원 신청 전환율(방문 → 가입 → 신청 제출)은 PostHog 이벤트(join_viewed, signup_completed, join_submitted)에서만 나온다. 확인 안 됨.
--   board_waiting_users는 승인이나 거절 때 행이 지워져 신청 이력이 남지 않는다. 그래서 신청자 수를 DB로 셀 수 없고, 이 쿼리는 승인된 비율만 본다.
-- 읽기 전용 SELECT.
with params as (select 33 as cohort, 30 as lookback_days),
target as (
  select b.id, b.first_day
  from boards b, params
  where b.cohort = params.cohort
),
new_users as (
  select u.id
  from users u, target t, params
  where u.created_at >= t.first_day - make_interval(days => params.lookback_days)
    and u.created_at < t.first_day
)
select
  (select cohort from params) as cohort,
  (select count(*) from new_users) as new_users,
  (select count(*) from new_users n
    where exists (
      select 1 from user_board_permissions p, target t
      where p.user_id = n.id and p.board_id = t.id and p.permission = 'write'
    )) as approved,
  round((select count(*) from new_users n
    where exists (
      select 1 from user_board_permissions p, target t
      where p.user_id = n.id and p.board_id = t.id and p.permission = 'write'
    ))::numeric / nullif((select count(*) from new_users), 0), 3) as conversion_rate;
