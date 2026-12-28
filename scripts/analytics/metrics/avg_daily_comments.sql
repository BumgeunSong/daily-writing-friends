-- 지표: 하루 평균 댓글 수
-- 정의: 기수 시작 후 0~14일 구간에 대상 기수 글에 달린 댓글 수를 경과 일수로 나눈 값.
-- 분자: 대상 기수 글(posts.board_id)에 달린 comments 수. 대댓글(replies)은 세지 않는다.
-- 분모: 구간 일수. 끝난 기수는 15일. 진행 중 기수는 오늘(KST)까지 경과한 날 수이고 오늘도 1일로 센다.
-- 기준 기간: boards.first_day의 KST 날짜(day 0)부터 +14일. 기수끼리는 반드시 이 같은 구간으로 비교한다.
-- 공개 범위: posts.visibility로 거르지 않는다. 비공개 글과 그 댓글도 센다.
-- 전제: 기수 번호당 보드는 하나다. 0기와 9기는 보드가 둘이라 이 SQL이 맞지 않는다.
-- 신규: 쓰지 않는다.
-- 첫 글: 쓰지 않는다.
-- KST 규칙: comments.created_at을 Asia/Seoul 날짜로 바꿔 구간을 자른다.
-- 주의: 진행 중 기수는 오늘 댓글이 아직 쌓이는 중이라 값이 시각에 따라 바뀐다.
-- 읽기 전용 SELECT. 기수 번호는 아래 params만 바꾼다.
with params as (select 33 as cohort),
target as (
  select b.id, (b.first_day at time zone 'Asia/Seoul')::date as day0
  from boards b, params
  where b.cohort = params.cohort
),
window_comments as (
  select count(*) as n
  from comments c
  join posts p on p.id = c.post_id
  join target t on t.id = p.board_id
  where (c.created_at at time zone 'Asia/Seoul')::date between t.day0 and t.day0 + 14
),
elapsed as (
  select greatest(0, least(15, ((now() at time zone 'Asia/Seoul')::date - day0) + 1)) as days from target
)
select
  (select cohort from params) as cohort,
  (select n from window_comments) as comments_in_window,
  (select days from elapsed) as days,
  round((select n from window_comments)::numeric / nullif((select days from elapsed), 0), 1) as avg_daily_comments;
