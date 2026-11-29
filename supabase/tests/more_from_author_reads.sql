-- Regression test for the post-detail '더보기' query: the author's public posts
-- read through posts_feed. The view bypasses RLS, so its WHERE is the only gate
-- keeping other boards' titles and previews away from a reader without access.
-- Runs inside a transaction and rolls back.
--
--   docker exec -i supabase_db_<project> psql -U postgres -v ON_ERROR_STOP=1 \
--     < supabase/tests/more_from_author_reads.sql
--
-- Any failed assertion raises and aborts the script with a non-zero exit code.

BEGIN;

SET LOCAL session_replication_role = replica;

INSERT INTO auth.users (id, instance_id, aud, role, email) VALUES
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'author@test.local'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'reader@test.local'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'outsider@test.local');
INSERT INTO public.users (id) VALUES
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000b1'),
  ('00000000-0000-0000-0000-0000000000c1');
INSERT INTO public.boards (id, title) VALUES ('t-open', 't'), ('t-closed', 't');
-- Author is in both boards, the reader only in t-open, the outsider in neither.
INSERT INTO public.user_board_permissions (user_id, board_id, permission) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 't-open', 'write'),
  ('00000000-0000-0000-0000-0000000000a1', 't-closed', 'write'),
  ('00000000-0000-0000-0000-0000000000b1', 't-open', 'write');
INSERT INTO public.posts (id, board_id, author_id, author_name, title, content, visibility) VALUES
  ('t-open-public',    't-open',   '00000000-0000-0000-0000-0000000000a1', 'author', 'open public',    '<p>preview</p>', 'public'),
  ('t-open-private',   't-open',   '00000000-0000-0000-0000-0000000000a1', 'author', 'open private',   '<p>secret</p>',  'private'),
  ('t-closed-public',  't-closed', '00000000-0000-0000-0000-0000000000a1', 'author', 'closed public',  '<p>hidden</p>',  'public'),
  ('t-closed-private', 't-closed', '00000000-0000-0000-0000-0000000000a1', 'author', 'closed private', '<p>hidden</p>',  'private');

CREATE FUNCTION pg_temp.ids_as(uid text, q text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE ids text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  EXECUTE 'SELECT coalesce(string_agg(id, '','' ORDER BY id), '''') FROM (' || q || ') s' INTO ids;
  RESET ROLE;
  RETURN ids;
END $$;

CREATE FUNCTION pg_temp.assert_that(label text, cond boolean) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF;
  RAISE NOTICE 'ok: %', label;
END $$;

DO $$
DECLARE
  author  text := '00000000-0000-0000-0000-0000000000a1';
  reader  text := '00000000-0000-0000-0000-0000000000b1';
  outside text := '00000000-0000-0000-0000-0000000000c1';
  more_from_author text := $q$SELECT id FROM posts_feed
    WHERE author_id = '00000000-0000-0000-0000-0000000000a1' AND visibility = 'public'$q$;
BEGIN
  PERFORM pg_temp.assert_that('reader sees only public posts of boards they belong to',
    pg_temp.ids_as(reader, more_from_author) = 't-open-public');
  PERFORM pg_temp.assert_that('reader never gets another board title or preview',
    pg_temp.ids_as(reader, $q$SELECT id FROM posts_feed WHERE board_id = 't-closed'$q$) = '');
  PERFORM pg_temp.assert_that('outsider reads nothing',
    pg_temp.ids_as(outside, more_from_author) = '');
  -- Why the visibility filter is required: without it the reader sees the title of a private post.
  PERFORM pg_temp.assert_that('without the visibility filter a private post leaks its title',
    pg_temp.ids_as(reader, $q$SELECT id FROM posts_feed WHERE author_id = '00000000-0000-0000-0000-0000000000a1'$q$) = 't-open-private,t-open-public');
  PERFORM pg_temp.assert_that('private preview is masked for the reader',
    pg_temp.ids_as(reader, $q$SELECT id FROM posts_feed WHERE id = 't-open-private' AND content_preview IS NULL$q$) = 't-open-private');
  -- The author reads all of their own public posts, wherever they were written.
  PERFORM pg_temp.assert_that('author reads their own public posts across boards',
    pg_temp.ids_as(author, more_from_author) = 't-closed-public,t-open-public');
END $$;

ROLLBACK;
