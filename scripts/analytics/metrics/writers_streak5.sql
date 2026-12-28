-- 지표: 5일 이상 연속 작성자 수
-- 정의: 기수 시작 후 0~14일 구간에서 KST 날짜 기준으로 5일 이상 연속 글을 쓴 사용자 수.
-- 분자: 연속 작성일이 5일 이상인 작성자 수. 같은 날 여러 글은 하루로 센다.
-- 분모: 같은 구간에 글을 쓴 사용자 수와, 쓰기 권한자 수를 함께 보여 준다.
-- 기준 기간: boards.first_day의 KST 날짜(day 0)부터 +14일까지 15일이다.
-- 신규: 쓰지 않는다.
-- 첫 글: 쓰지 않는다. 구간 안 글은 모두 센다.
-- KST 규칙: posts.created_at을 Asia/Seoul로 바꾼 날짜로 묶는다. 연속은 날짜가 하루씩 이어진 경우다.
-- 읽기 전용 SELECT. 기수 번호는 아래 params만 바꾼다.
with params as (select 33 as cohort),
target as (
  select b.id, (b.first_day at time zone 'Asia/Seoul')::date as day0
  from boards b, params
  where b.cohort = params.cohort
),
post_days as (
  select distinct p.author_id, (p.created_at at time zone 'Asia/Seoul')::date as d
  from posts p
  join target t on t.id = p.board_id
  where (p.created_at at time zone 'Asia/Seoul')::date between t.day0 and t.day0 + 14
),
grouped as (
  select author_id, d,
         d - (dense_rank() over (partition by author_id order by d))::int as grp
  from post_days
),
runs as (
  select author_id, count(*) as run_len from grouped group by author_id, grp
)
select
  (select cohort from params) as cohort,
  (select count(*) from target t join user_board_permissions p on p.board_id = t.id and p.permission = 'write') as write_permission_holders,
  (select count(distinct author_id) from post_days) as writers_in_window,
  count(distinct author_id) filter (where run_len >= 5) as streak5_writers
from runs;
