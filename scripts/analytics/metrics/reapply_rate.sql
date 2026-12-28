-- 지표: 다음 기수 재신청률
-- 정의: 직전 기수 쓰기 권한자 중 다음 기수(params.cohort)에도 쓰기 권한이 있는 사람의 비율.
-- 분자: 직전 기수와 대상 기수 모두 permission = 'write'인 사용자 수.
-- 분모: 직전 기수(params.cohort - 1) permission = 'write'인 사용자 수.
-- 기준 기간: 시점 고정이 아닌 현재 권한 상태다. 승인은 운영자가 하므로 신청 마감 뒤에 본다.
-- 신규: 이 지표에 신규는 없다. 직전 기수에 없던 사람은 분모에 들지 않는다.
-- 첫 글: 쓰지 않는다.
-- KST 규칙: 날짜 비교가 없어 해당 없다.
-- 읽기 전용 SELECT. 기수 번호는 아래 params만 바꾼다.
with params as (select 33 as cohort),
prev_writers as (
  select p.user_id
  from user_board_permissions p
  join boards b on b.id = p.board_id
  where b.cohort = (select cohort - 1 from params) and p.permission = 'write'
),
reapplied as (
  select pw.user_id
  from prev_writers pw
  where exists (
    select 1
    from user_board_permissions p
    join boards b on b.id = p.board_id
    where p.user_id = pw.user_id
      and b.cohort = (select cohort from params)
      and p.permission = 'write'
  )
)
select
  (select cohort from params) as cohort,
  (select count(*) from prev_writers) as prev_writers,
  (select count(*) from reapplied) as reapplied,
  round((select count(*) from reapplied)::numeric
        / nullif((select count(*) from prev_writers), 0), 3) as reapply_rate;
