-- SQL test for the post-publish trigger notify_on_public_post (migration 20261215000000).
--
-- Run with:
--   docker exec -i supabase_db_DailyWritingFriends \
--     psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
--     < tests/e2e/sql/post-visibility-notify.test.sql
--
-- The trigger calls the question-generation Edge Function through pg_net, which queues one row per call in
-- net.http_request_queue inside the caller's transaction. So a rolled-back transaction leaves no queue rows, and
-- counting the queued bodies tells whether the trigger fired for each visibility.
-- Expected: fires for 'members' and 'board', not for 'private' and not for NULL (nothing is sent for a post we
-- cannot classify). A 'public' value written by an old client is normalized to 'board' first, so it fires too.

BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, email_confirmed_at, created_at, updated_at)
VALUES ('f1000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000000'::uuid, 'notify-author@example.com', 'authenticated', 'authenticated', now(), now(), now())
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.users (id, real_name, nickname) VALUES ('f1000000-0000-0000-0000-000000000001'::uuid, 'Notify', 'notify-author');
INSERT INTO public.boards (id, title, cohort) VALUES ('notify-board', 'Notify board', 31);

-- The function needs both config rows. Real values are irrelevant: nothing leaves the transaction.
INSERT INTO public.app_config (key, value) VALUES ('edge_function_url', 'http://localhost/functions/v1')
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
INSERT INTO public.app_config (key, value) VALUES ('service_role_key', 'test-only')
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

CREATE OR REPLACE FUNCTION pg_temp.queued_calls(p_post_id TEXT) RETURNS BIGINT LANGUAGE sql AS $$
  SELECT count(*) FROM net.http_request_queue q WHERE convert_from(q.body, 'UTF8')::jsonb ->> 'post_id' = p_post_id;
$$;

CREATE OR REPLACE FUNCTION pg_temp.assert_calls(p_label TEXT, p_post_id TEXT, p_expected BIGINT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v_actual BIGINT := pg_temp.queued_calls(p_post_id);
BEGIN
  IF v_actual <> p_expected THEN
    RAISE EXCEPTION '% : expected % queued call(s) but got %', p_label, p_expected, v_actual;
  END IF;
  RAISE NOTICE 'ok: %', p_label;
END $$;

INSERT INTO public.posts (id, board_id, author_id, author_name, title, content, visibility) VALUES
  ('n-members', 'notify-board', 'f1000000-0000-0000-0000-000000000001'::uuid, 'Notify', 't', 'c', 'members'),
  ('n-board',   'notify-board', 'f1000000-0000-0000-0000-000000000001'::uuid, 'Notify', 't', 'c', 'board'),
  ('n-private', 'notify-board', 'f1000000-0000-0000-0000-000000000001'::uuid, 'Notify', 't', 'c', 'private'),
  ('n-null',    'notify-board', 'f1000000-0000-0000-0000-000000000001'::uuid, 'Notify', 't', 'c', NULL),
  ('n-legacy',  'notify-board', 'f1000000-0000-0000-0000-000000000001'::uuid, 'Notify', 't', 'c', 'public');

SELECT pg_temp.assert_calls('members post triggers question generation', 'n-members', 1);
SELECT pg_temp.assert_calls('board post triggers question generation', 'n-board', 1);
SELECT pg_temp.assert_calls('private post does not', 'n-private', 0);
SELECT pg_temp.assert_calls('post with NULL visibility does not', 'n-null', 0);
SELECT pg_temp.assert_calls('legacy public (normalized to board) triggers', 'n-legacy', 1);

-- The condition is an allow list. A value added to the CHECK later must not start calling the function by
-- accident, so simulate one: lift the CHECK inside this transaction (rolled back below) and insert an unknown value.
ALTER TABLE public.posts DROP CONSTRAINT posts_visibility_check;
INSERT INTO public.posts (id, board_id, author_id, author_name, title, content, visibility)
VALUES ('n-future', 'notify-board', 'f1000000-0000-0000-0000-000000000001'::uuid, 'Notify', 't', 'c', 'some-future-value');
SELECT pg_temp.assert_calls('a value that is not on the allow list does not trigger (allow list, not "<> private")', 'n-future', 0);

ROLLBACK;
