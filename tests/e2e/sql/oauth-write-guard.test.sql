-- SQL tests for migration 20261212000000_deny_oauth_client_writes.
--
-- Run with:
--   docker exec -i supabase_db_DailyWritingFriends \
--     psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
--     < tests/e2e/sql/oauth-write-guard.test.sql
--
-- CI runs the same file against a fresh `supabase start` (.github/workflows/oauth-write-guard.yml).
-- 1) Coverage: no table may lack the RESTRICTIVE write guard. A migration that creates a table
--    must call public.deny_oauth_client_writes('<table>'), otherwise this fails.
-- 2) Behaviour: a token carrying client_id (OAuth) cannot write; a web session token still can.

BEGIN;

DO $$
DECLARE v_missing text;
BEGIN
  SELECT string_agg(table_name, ', ') INTO v_missing FROM public.tables_missing_oauth_write_guard();
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'tables without the OAuth write guard: %. Call public.deny_oauth_client_writes(''<table>'') in the migration that creates them.', v_missing;
  END IF;
END $$;

-- The check itself must catch the blind spots, not only the happy path.
-- (Everything below is rolled back at the end.)
DO $$
DECLARE v_list text;
BEGIN
  -- A table without RLS is writable by anyone with a grant, OAuth tokens included.
  CREATE TABLE public.guard_probe_no_rls (id int);
  SELECT string_agg(table_name, ', ') INTO v_list FROM public.tables_missing_oauth_write_guard();
  IF v_list IS NULL OR v_list NOT LIKE '%guard_probe_no_rls (RLS off)%' THEN
    RAISE EXCEPTION 'a public table without RLS was not reported (got: %)', v_list;
  END IF;
  DROP TABLE public.guard_probe_no_rls;

  -- A same-named RESTRICTIVE policy that does not look at client_id must not count as the guard.
  DROP POLICY oauth_clients_cannot_delete ON public.likes;
  CREATE POLICY oauth_clients_cannot_delete ON public.likes AS RESTRICTIVE FOR DELETE USING (true);
  SELECT string_agg(table_name, ', ') INTO v_list FROM public.tables_missing_oauth_write_guard();
  IF v_list IS NULL OR v_list NOT LIKE '%public.likes%' THEN
    RAISE EXCEPTION 'a look-alike USING (true) policy passed the check (got: %)', v_list;
  END IF;
  PERFORM public.deny_oauth_client_writes('public.likes'::regclass);
END $$;

INSERT INTO auth.users (id, instance_id, email, aud, role, email_confirmed_at, created_at, updated_at)
VALUES ('e0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000000'::uuid, 'fixture-oauth-guard@example.com', 'authenticated', 'authenticated', now(), now(), now());
INSERT INTO public.users (id, real_name, nickname, kakao_id, onboarding_complete)
VALUES ('e0000000-0000-0000-0000-000000000001'::uuid, 'Guard', 'guard', 'k-guard', true);
INSERT INTO public.boards (id, title, cohort) VALUES ('guard-board', 'Guard board', 99);
INSERT INTO public.user_board_permissions (user_id, board_id, permission)
VALUES ('e0000000-0000-0000-0000-000000000001'::uuid, 'guard-board', 'write');
INSERT INTO public.posts (id, board_id, author_id, author_name, title, content, visibility)
VALUES ('guard-post', 'guard-board', 'e0000000-0000-0000-0000-000000000001'::uuid, 'Guard', 'mine', 'body', 'public');
INSERT INTO public.comments (id, post_id, user_id, user_name, content)
VALUES ('guard-comment', 'guard-post', 'e0000000-0000-0000-0000-000000000001'::uuid, 'Guard', 'hi');

-- Session of the same user, with an OAuth client_id claim.
SET LOCAL role authenticated;
SET LOCAL request.jwt.claims = '{"sub":"e0000000-0000-0000-0000-000000000001","role":"authenticated","client_id":"11111111-1111-1111-1111-111111111111"}';

-- Reads keep working.
DO $$
BEGIN
  IF (SELECT count(*) FROM public.posts WHERE id = 'guard-post') <> 1 THEN
    RAISE EXCEPTION 'OAuth token lost read access to posts';
  END IF;
END $$;

-- Writes are rejected: INSERT raises, UPDATE/DELETE silently match zero rows.
DO $$
DECLARE v_rows bigint;
BEGIN
  BEGIN
    INSERT INTO public.posts (id, board_id, author_id, author_name, title, content, visibility)
    VALUES ('guard-post-2', 'guard-board', 'e0000000-0000-0000-0000-000000000001'::uuid, 'Guard', 't', 'c', 'public');
    RAISE EXCEPTION 'OAuth token inserted into posts';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    INSERT INTO public.comments (id, post_id, user_id, user_name, content)
    VALUES ('guard-comment-2', 'guard-post', 'e0000000-0000-0000-0000-000000000001'::uuid, 'Guard', 'x');
    RAISE EXCEPTION 'OAuth token inserted into comments';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  UPDATE public.posts SET title = 'tampered' WHERE id = 'guard-post';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'OAuth token updated posts'; END IF;

  UPDATE public.users SET bio = 'tampered' WHERE id = 'e0000000-0000-0000-0000-000000000001'::uuid;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'OAuth token updated users'; END IF;

  DELETE FROM public.comments WHERE id = 'guard-comment';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'OAuth token deleted comments'; END IF;

  BEGIN
    INSERT INTO storage.objects (bucket_id, name, owner)
    VALUES ('post-images', 'e0000000-0000-0000-0000-000000000001/oauth.png', 'e0000000-0000-0000-0000-000000000001'::uuid);
    RAISE EXCEPTION 'OAuth token inserted into storage.objects';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- The web session token (no client_id) is unaffected.
SET LOCAL request.jwt.claims = '{"sub":"e0000000-0000-0000-0000-000000000001","role":"authenticated"}';

DO $$
DECLARE v_rows bigint;
BEGIN
  INSERT INTO public.comments (id, post_id, user_id, user_name, content)
  VALUES ('guard-comment-3', 'guard-post', 'e0000000-0000-0000-0000-000000000001'::uuid, 'Guard', 'ok');

  UPDATE public.posts SET title = 'edited' WHERE id = 'guard-post';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN RAISE EXCEPTION 'web session lost write access to posts'; END IF;

  DELETE FROM public.comments WHERE id = 'guard-comment-3';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN RAISE EXCEPTION 'web session lost delete access to comments'; END IF;
END $$;

ROLLBACK;
