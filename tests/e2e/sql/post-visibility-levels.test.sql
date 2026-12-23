-- SQL tests for migration 20261215000000_post_visibility_three_levels.
--
-- Run with:
--   docker exec -i supabase_db_DailyWritingFriends \
--     psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
--     < tests/e2e/sql/post-visibility-levels.test.sql
--
-- Matrix: 3 visibility levels (members / board / private) x 5 viewers
--   author, same-board member, other-board member, no-permission user, logged out.
-- Each cell checks reading (posts, posts_detail, posts_feed, comments, likes) and writing
-- (comment, like). Everything runs in one transaction that is rolled back.

BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, email_confirmed_at, created_at, updated_at)
VALUES
  ('f0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000000'::uuid, 'vis-author@example.com',  'authenticated', 'authenticated', now(), now(), now()),
  ('f0000000-0000-0000-0000-000000000002'::uuid, '00000000-0000-0000-0000-000000000000'::uuid, 'vis-member@example.com',  'authenticated', 'authenticated', now(), now(), now()),
  ('f0000000-0000-0000-0000-000000000003'::uuid, '00000000-0000-0000-0000-000000000000'::uuid, 'vis-other@example.com',   'authenticated', 'authenticated', now(), now(), now()),
  ('f0000000-0000-0000-0000-000000000004'::uuid, '00000000-0000-0000-0000-000000000000'::uuid, 'vis-nobody@example.com',  'authenticated', 'authenticated', now(), now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.users (id, real_name, nickname)
VALUES
  ('f0000000-0000-0000-0000-000000000001'::uuid, 'Author', 'vis-author'),
  ('f0000000-0000-0000-0000-000000000002'::uuid, 'Member', 'vis-member'),
  ('f0000000-0000-0000-0000-000000000003'::uuid, 'Other',  'vis-other'),
  ('f0000000-0000-0000-0000-000000000004'::uuid, 'Nobody', 'vis-nobody');

INSERT INTO public.boards (id, title, cohort)
VALUES ('vis-board-a', 'Cohort A', 21), ('vis-board-b', 'Cohort B', 22);

-- author + member belong to A, other belongs to B, nobody belongs to none.
INSERT INTO public.user_board_permissions (user_id, board_id, permission)
VALUES
  ('f0000000-0000-0000-0000-000000000001'::uuid, 'vis-board-a', 'write'),
  ('f0000000-0000-0000-0000-000000000002'::uuid, 'vis-board-a', 'write'),
  ('f0000000-0000-0000-0000-000000000003'::uuid, 'vis-board-b', 'write');

INSERT INTO public.posts (id, board_id, author_id, author_name, title, content, visibility)
VALUES
  ('vis-members', 'vis-board-a', 'f0000000-0000-0000-0000-000000000001'::uuid, 'Author', 'T members', 'body members', 'members'),
  ('vis-board',   'vis-board-a', 'f0000000-0000-0000-0000-000000000001'::uuid, 'Author', 'T board',   'body board',   'board'),
  ('vis-private', 'vis-board-a', 'f0000000-0000-0000-0000-000000000001'::uuid, 'Author', 'T private', 'body private', 'private');

INSERT INTO public.comments (id, post_id, user_id, user_name, content)
VALUES
  ('vis-c-members', 'vis-members', 'f0000000-0000-0000-0000-000000000002'::uuid, 'Member', 'c1'),
  ('vis-c-board',   'vis-board',   'f0000000-0000-0000-0000-000000000002'::uuid, 'Member', 'c2'),
  ('vis-c-private', 'vis-private', 'f0000000-0000-0000-0000-000000000002'::uuid, 'Member', 'c3');

-- Board B's own post with the other-board member's own comment and reply (re-parenting attack source).
INSERT INTO public.posts (id, board_id, author_id, author_name, title, content, visibility)
VALUES ('vis-b-board', 'vis-board-b', 'f0000000-0000-0000-0000-000000000003'::uuid, 'Other', 'T b', 'body b', 'board');
INSERT INTO public.comments (id, post_id, user_id, user_name, content)
VALUES ('vis-c-b', 'vis-b-board', 'f0000000-0000-0000-0000-000000000003'::uuid, 'Other', 'my own comment');
INSERT INTO public.replies (id, post_id, comment_id, user_id, user_name, content)
VALUES ('vis-r-b', 'vis-b-board', 'vis-c-b', 'f0000000-0000-0000-0000-000000000003'::uuid, 'Other', 'my own reply');

INSERT INTO public.likes (id, post_id, user_id, user_name)
VALUES ('vis-l-members', 'vis-members', 'f0000000-0000-0000-0000-000000000002'::uuid, 'Member');

CREATE OR REPLACE FUNCTION pg_temp.assert_count(p_label TEXT, p_sql TEXT, p_expected BIGINT)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v_actual BIGINT;
BEGIN
  EXECUTE p_sql INTO v_actual;
  IF v_actual IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION '% : expected % row(s) but got %', p_label, p_expected, v_actual;
  END IF;
  RAISE NOTICE 'ok: %', p_label;
END $$;

-- Asserts that a write is rejected by RLS (42501) or allowed.
CREATE OR REPLACE FUNCTION pg_temp.assert_write(p_label TEXT, p_sql TEXT, p_allowed BOOLEAN)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v_ok BOOLEAN := true;
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN insufficient_privilege THEN
    v_ok := false;
  END;
  IF v_ok IS DISTINCT FROM p_allowed THEN
    RAISE EXCEPTION '% : write allowed=% but expected %', p_label, v_ok, p_allowed;
  END IF;
  RAISE NOTICE 'ok: %', p_label;
END $$;

-- Reads on one post as the current identity. p_body: may read the body via posts_detail.
CREATE OR REPLACE FUNCTION pg_temp.check_reads(
  p_who TEXT, p_post TEXT, p_posts_row BIGINT, p_detail_row BIGINT, p_detail_body BIGINT,
  p_feed_row BIGINT, p_comments BIGINT
) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.assert_count(p_who || ' / ' || p_post || ' / posts row',
    format($q$SELECT count(*) FROM public.posts WHERE id = %L$q$, p_post), p_posts_row);
  PERFORM pg_temp.assert_count(p_who || ' / ' || p_post || ' / posts_detail row',
    format($q$SELECT count(*) FROM public.posts_detail WHERE id = %L$q$, p_post), p_detail_row);
  PERFORM pg_temp.assert_count(p_who || ' / ' || p_post || ' / posts_detail body',
    format($q$SELECT count(*) FROM public.posts_detail WHERE id = %L AND content IS NOT NULL$q$, p_post), p_detail_body);
  PERFORM pg_temp.assert_count(p_who || ' / ' || p_post || ' / posts_feed row',
    format($q$SELECT count(*) FROM public.posts_feed WHERE id = %L$q$, p_post), p_feed_row);
  PERFORM pg_temp.assert_count(p_who || ' / ' || p_post || ' / comments',
    format($q$SELECT count(*) FROM public.comments WHERE post_id = %L$q$, p_post), p_comments);
END $$;


-- ---------------------------------------------------------------
-- Column lists of the two views must not drift apart (posts_detail is a copy of posts_feed).
-- ---------------------------------------------------------------
SELECT pg_temp.assert_count('posts_detail has exactly the columns of posts_feed',
  $q$SELECT count(*) FROM (
       (SELECT attname, atttypid, attnum FROM pg_attribute WHERE attrelid = 'public.posts_feed'::regclass AND attnum > 0 AND NOT attisdropped
        EXCEPT
        SELECT attname, atttypid, attnum FROM pg_attribute WHERE attrelid = 'public.posts_detail'::regclass AND attnum > 0 AND NOT attisdropped)
       UNION ALL
       (SELECT attname, atttypid, attnum FROM pg_attribute WHERE attrelid = 'public.posts_detail'::regclass AND attnum > 0 AND NOT attisdropped
        EXCEPT
        SELECT attname, atttypid, attnum FROM pg_attribute WHERE attrelid = 'public.posts_feed'::regclass AND attnum > 0 AND NOT attisdropped)
     ) d$q$, 0);

-- ---------------------------------------------------------------
-- Legacy value written by an old client is stored as 'board'.
-- ---------------------------------------------------------------
INSERT INTO public.posts (id, board_id, author_id, author_name, title, content, visibility)
VALUES ('vis-legacy', 'vis-board-a', 'f0000000-0000-0000-0000-000000000001'::uuid, 'Author', 'legacy', 'b', 'public');
SELECT pg_temp.assert_count('legacy public is stored as board',
  $q$SELECT count(*) FROM public.posts WHERE id = 'vis-legacy' AND visibility = 'board'$q$, 1);

-- ===============================================================
-- Author (board A)
-- ===============================================================
SET LOCAL role authenticated;
SET LOCAL request.jwt.claims = '{"sub":"f0000000-0000-0000-0000-000000000001","role":"authenticated"}';
--                                 who      post           posts detail body feed comments
SELECT pg_temp.check_reads('author', 'vis-members', 1, 1, 1, 1, 1);
SELECT pg_temp.check_reads('author', 'vis-board',   1, 1, 1, 1, 1);
SELECT pg_temp.check_reads('author', 'vis-private', 1, 1, 1, 1, 1);

-- ===============================================================
-- Same-board member (board A)
-- ===============================================================
SET LOCAL request.jwt.claims = '{"sub":"f0000000-0000-0000-0000-000000000002","role":"authenticated"}';
SELECT pg_temp.check_reads('member', 'vis-members', 1, 1, 1, 1, 1);
SELECT pg_temp.check_reads('member', 'vis-board',   1, 1, 1, 1, 1);
-- private: row visible in feed/detail (existence), body masked, posts table hides it.
SELECT pg_temp.check_reads('member', 'vis-private', 0, 1, 0, 1, 1);
SELECT pg_temp.assert_write('member comments on members post',
  $q$INSERT INTO public.comments (id, post_id, user_id, user_name, content) VALUES ('w1','vis-members','f0000000-0000-0000-0000-000000000002','Member','x')$q$, true);
SELECT pg_temp.assert_write('member likes members post',
  $q$INSERT INTO public.likes (id, post_id, user_id, user_name) VALUES ('wl1','vis-board','f0000000-0000-0000-0000-000000000002','Member')$q$, true);

-- ===============================================================
-- Other-board member (board B): the cross-cohort reader
-- ===============================================================
SET LOCAL request.jwt.claims = '{"sub":"f0000000-0000-0000-0000-000000000003","role":"authenticated"}';
-- members: reads post, body and comments (2: seed + the member's write above) by link, but it is NOT in the feed.
SELECT pg_temp.check_reads('other-board', 'vis-members', 1, 1, 1, 0, 2);
-- board / private: attack by id must return nothing on every path.
SELECT pg_temp.check_reads('other-board', 'vis-board',   0, 0, 0, 0, 0);
SELECT pg_temp.check_reads('other-board', 'vis-private', 0, 0, 0, 0, 0);
SELECT pg_temp.assert_count('other-board sees the like on a members post',
  $q$SELECT count(*) FROM public.likes WHERE post_id = 'vis-members'$q$, 1);
SELECT pg_temp.assert_count('other-board feed of board A is empty',
  $q$SELECT count(*) FROM public.posts_feed WHERE board_id = 'vis-board-a'$q$, 0);
SELECT pg_temp.assert_write('other-board cannot comment on members post',
  $q$INSERT INTO public.comments (id, post_id, user_id, user_name, content) VALUES ('w2','vis-members','f0000000-0000-0000-0000-000000000003','Other','x')$q$, false);
SELECT pg_temp.assert_write('other-board cannot reply on members post',
  $q$INSERT INTO public.replies (id, post_id, comment_id, user_id, user_name, content) VALUES ('wr2','vis-members','vis-c-members','f0000000-0000-0000-0000-000000000003','Other','x')$q$, false);
SELECT pg_temp.assert_write('other-board cannot like members post',
  $q$INSERT INTO public.likes (id, post_id, user_id, user_name) VALUES ('wl2','vis-members','f0000000-0000-0000-0000-000000000003','Other')$q$, false);
SELECT pg_temp.assert_write('other-board cannot react on a members-post comment',
  $q$INSERT INTO public.reactions (id, comment_id, user_id, user_name, reaction_type) VALUES ('wx2','vis-c-members','f0000000-0000-0000-0000-000000000003','Other','like')$q$, false);
SELECT pg_temp.assert_write('other-board cannot comment on board post',
  $q$INSERT INTO public.comments (id, post_id, user_id, user_name, content) VALUES ('w3','vis-board','f0000000-0000-0000-0000-000000000003','Other','x')$q$, false);
-- Re-parenting: UPDATE only checks auth.uid() = user_id, so without a guard the member could move their own
-- comment/reply onto a members post of another board and so skip the INSERT policy.
SELECT pg_temp.assert_write('other-board cannot move own comment onto a members post of another board',
  $q$UPDATE public.comments SET post_id = 'vis-members' WHERE id = 'vis-c-b'$q$, false);
SELECT pg_temp.assert_write('other-board cannot move own reply onto a members post of another board',
  $q$UPDATE public.replies SET post_id = 'vis-members' WHERE id = 'vis-r-b'$q$, false);
SELECT pg_temp.assert_write('other-board cannot move own reply under a comment of another board',
  $q$UPDATE public.replies SET comment_id = 'vis-c-members' WHERE id = 'vis-r-b'$q$, false);
-- A client that sends the whole row (or upserts) repeats the current post_id/comment_id. That is not re-parenting
-- and must succeed: the guard only rejects a changed value. (The guard once read NEW.comment_id on comments rows
-- and failed with "record new has no field comment_id" for every UPDATE that listed post_id.)
SELECT pg_temp.assert_write('same post_id on own comment is accepted',
  $q$UPDATE public.comments SET post_id = 'vis-b-board', content = 'full row' WHERE id = 'vis-c-b'$q$, true);
SELECT pg_temp.assert_write('same post_id and comment_id on own reply are accepted',
  $q$UPDATE public.replies SET post_id = 'vis-b-board', comment_id = 'vis-c-b', content = 'full row' WHERE id = 'vis-r-b'$q$, true);
SELECT pg_temp.assert_write('upsert of own comment with the same post_id is accepted',
  $q$INSERT INTO public.comments (id, post_id, user_id, user_name, content)
     VALUES ('vis-c-b', 'vis-b-board', 'f0000000-0000-0000-0000-000000000003', 'Other', 'upserted')
     ON CONFLICT (id) DO UPDATE SET post_id = EXCLUDED.post_id, content = EXCLUDED.content$q$, true);
SELECT pg_temp.assert_count('same-value updates left the rows where they were',
  $q$SELECT (SELECT count(*) FROM public.comments WHERE id = 'vis-c-b' AND post_id = 'vis-b-board' AND content = 'upserted')
          + (SELECT count(*) FROM public.replies WHERE id = 'vis-r-b' AND post_id = 'vis-b-board' AND comment_id = 'vis-c-b')$q$, 2);
SELECT pg_temp.assert_write('other-board can still edit own comment content',
  $q$UPDATE public.comments SET content = 'edited' WHERE id = 'vis-c-b'$q$, true);
SELECT pg_temp.assert_count('own comment stayed on its post',
  $q$SELECT count(*) FROM public.comments WHERE id = 'vis-c-b' AND post_id = 'vis-b-board' AND content = 'edited'$q$, 1);
-- likes and reactions have no UPDATE policy: RLS turns the UPDATE into a no-op instead of an error.
UPDATE public.likes SET post_id = 'vis-b-board' WHERE id = 'vis-l-members';
SELECT pg_temp.assert_count('likes cannot be moved by UPDATE (no UPDATE policy)',
  $q$SELECT count(*) FROM public.likes WHERE id = 'vis-l-members' AND post_id = 'vis-members'$q$, 1);

SELECT pg_temp.assert_write('other-board cannot like private post',
  $q$INSERT INTO public.likes (id, post_id, user_id, user_name) VALUES ('wl3','vis-private','f0000000-0000-0000-0000-000000000003','Other')$q$, false);

-- ===============================================================
-- No-permission user (holds no board permission at all)
-- ===============================================================
SET LOCAL request.jwt.claims = '{"sub":"f0000000-0000-0000-0000-000000000004","role":"authenticated"}';
SELECT pg_temp.check_reads('no-permission', 'vis-members', 1, 1, 1, 0, 2);
SELECT pg_temp.check_reads('no-permission', 'vis-board',   0, 0, 0, 0, 0);
SELECT pg_temp.check_reads('no-permission', 'vis-private', 0, 0, 0, 0, 0);
SELECT pg_temp.assert_write('no-permission cannot comment on members post',
  $q$INSERT INTO public.comments (id, post_id, user_id, user_name, content) VALUES ('w4','vis-members','f0000000-0000-0000-0000-000000000004','Nobody','x')$q$, false);
SELECT pg_temp.assert_write('no-permission cannot like members post',
  $q$INSERT INTO public.likes (id, post_id, user_id, user_name) VALUES ('wl4','vis-members','f0000000-0000-0000-0000-000000000004','Nobody')$q$, false);

-- ===============================================================
-- Logged out (anon key, no session)
-- ===============================================================
SET LOCAL role anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';
SELECT pg_temp.assert_count('anon reads no posts', $q$SELECT count(*) FROM public.posts WHERE id LIKE 'vis-%'$q$, 0);
SELECT pg_temp.assert_count('anon reads no posts_feed', $q$SELECT count(*) FROM public.posts_feed WHERE id LIKE 'vis-%'$q$, 0);
SELECT pg_temp.assert_count('anon reads no comments', $q$SELECT count(*) FROM public.comments WHERE post_id LIKE 'vis-%'$q$, 0);
SELECT pg_temp.assert_count('anon reads no likes', $q$SELECT count(*) FROM public.likes WHERE post_id LIKE 'vis-%'$q$, 0);
SELECT pg_temp.assert_write('anon cannot comment on members post',
  $q$INSERT INTO public.comments (id, post_id, user_id, user_name, content) VALUES ('w5','vis-members','f0000000-0000-0000-0000-000000000004','Nobody','x')$q$, false);

-- posts_detail is not even granted to anon.
SELECT pg_temp.assert_write('anon cannot select posts_detail',
  $q$SELECT 1 FROM public.posts_detail$q$, false);

-- ===============================================================
-- Catalog checks (run as the fixture owner)
-- ===============================================================
RESET role;
SELECT pg_temp.assert_count('posts_detail grants no write privileges to authenticated/anon',
  $q$SELECT count(*) FROM (VALUES ('authenticated'), ('anon')) r(role),
       (VALUES ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) p(priv)
     WHERE has_table_privilege(r.role, 'public.posts_detail', p.priv)$q$, 0);
SELECT pg_temp.assert_count('anon has no SELECT on posts_detail',
  $q$SELECT count(*) FROM (SELECT 1 WHERE has_table_privilege('anon', 'public.posts_detail', 'SELECT')) x$q$, 0);
SELECT pg_temp.assert_count('dead can_read_post is gone',
  $q$SELECT count(*) FROM pg_proc WHERE proname = 'can_read_post' AND pronamespace = 'public'::regnamespace$q$, 0);
SELECT pg_temp.assert_count('drafts.visibility rejects unknown values',
  $q$SELECT count(*) FROM pg_constraint WHERE conname = 'drafts_visibility_check' AND convalidated$q$, 1);
SELECT pg_temp.assert_count('posts visibility check is validated and strict',
  $q$SELECT count(*) FROM pg_constraint WHERE conname = 'posts_visibility_check' AND convalidated
       AND pg_get_constraintdef(oid) NOT LIKE '%public%'$q$, 1);

ROLLBACK;
