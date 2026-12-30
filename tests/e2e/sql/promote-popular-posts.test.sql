-- SQL test for public.promote_popular_posts() (migration 20261230000000).
--
-- Run with:
--   docker exec -i supabase_db_DailyWritingFriends \
--     psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
--     < tests/e2e/sql/promote-popular-posts.test.sql
--
-- Everything runs in one rolled-back transaction. now() is fixed inside it, so "48 hours old" is exact.
-- Score = likes by people other than the author. Counter triggers keep posts.engagement_score in sync.

BEGIN;

INSERT INTO public.boards (id, title, cohort) VALUES ('promo-board', 'Promo board', 31);

-- 12 users: u0 is the author, u1..u11 are other members.
INSERT INTO auth.users (id, instance_id, email, aud, role, email_confirmed_at, created_at, updated_at)
SELECT ('f2000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, '00000000-0000-0000-0000-000000000000'::uuid,
       'promo-' || g || '@example.com', 'authenticated', 'authenticated', now(), now(), now()
FROM generate_series(0, 11) g
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.users (id, real_name, nickname)
SELECT ('f2000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 'Promo' || g, 'promo-' || g
FROM generate_series(0, 11) g;

-- The like trigger queues pg_net calls; nothing leaves the transaction.
INSERT INTO public.app_config (key, value) VALUES ('edge_function_url', 'http://localhost/functions/v1')
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
INSERT INTO public.app_config (key, value) VALUES ('service_role_key', 'test-only')
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
INSERT INTO public.app_config (key, value) VALUES ('popular_promotion_enabled', 'true')
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
INSERT INTO public.app_config (key, value) VALUES ('popular_promotion_since', (now() - interval '100 hours')::text)
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

-- Creates a post owned by u0 (or p_author) with p_others likes from u1..u<p_others>.
CREATE OR REPLACE FUNCTION pg_temp.mk_post(p_id TEXT, p_visibility TEXT, p_age INTERVAL, p_others INT, p_author UUID DEFAULT 'f2000000-0000-0000-0000-000000000000')
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.posts (id, board_id, author_id, author_name, title, content, visibility, created_at)
  VALUES (p_id, 'promo-board', p_author, 'Promo0', 't', 'c', p_visibility, now() - p_age);
  INSERT INTO public.likes (id, post_id, user_id)
  SELECT p_id || '-l' || g, p_id, ('f2000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid
  FROM generate_series(1, p_others) g;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.expect(p_label TEXT, p_ok BOOLEAN) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF NOT p_ok THEN RAISE EXCEPTION 'FAIL: %', p_label; END IF;
  RAISE NOTICE 'ok: %', p_label;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.vis(p_id TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT visibility FROM public.posts WHERE id = p_id;
$$;

SELECT pg_temp.mk_post('p-ten',      'board',   interval '48 hours',          10);
SELECT pg_temp.mk_post('p-nine',     'board',   interval '48 hours',          9);
SELECT pg_temp.mk_post('p-young',    'board',   interval '47 hours 59 minutes', 10);
SELECT pg_temp.mk_post('p-private',  'private', interval '48 hours',          10);
SELECT pg_temp.mk_post('p-members',  'members', interval '48 hours',          10);
SELECT pg_temp.mk_post('p-old',      'board',   interval '200 hours',         10);
SELECT pg_temp.mk_post('p-poodle',   'board',   interval '48 hours',          10, '00000000-0000-4000-8000-00000000d001');
-- Author likes their own post once more: 9 others + 1 self is score 10 but must not count.
SELECT pg_temp.mk_post('p-self',     'board',   interval '48 hours',          9);
INSERT INTO public.likes (id, post_id, user_id)
VALUES ('p-self-lself', 'p-self', 'f2000000-0000-0000-0000-000000000000');

-- Author own comment: 9 others + 1 own comment is score 10 but only 9 count.
SELECT pg_temp.mk_post('p-selfc',    'board',   interval '48 hours',          9);
INSERT INTO public.comments (id, post_id, user_id, user_name, content)
VALUES ('p-selfc-c', 'p-selfc', 'f2000000-0000-0000-0000-000000000000', 'Promo0', 'own comment');
-- Author own reply: 8 likes + 1 comment by u1 + 1 own reply is score 10 but only 9 count.
SELECT pg_temp.mk_post('p-selfr',    'board',   interval '48 hours',          8);
INSERT INTO public.comments (id, post_id, user_id, user_name, content)
VALUES ('p-selfr-c', 'p-selfr', 'f2000000-0000-0000-0000-000000000001', 'Promo1', 'other comment');
INSERT INTO public.replies (id, comment_id, post_id, user_id, user_name, content)
VALUES ('p-selfr-r', 'p-selfr-c', 'p-selfr', 'f2000000-0000-0000-0000-000000000000', 'Promo0', 'own reply');

SELECT pg_temp.expect('p-selfc and p-selfr have engagement_score 10',
  (SELECT count(*) FROM public.posts WHERE id IN ('p-selfc', 'p-selfr') AND engagement_score = 10) = 2);
SELECT pg_temp.expect('p-self has engagement_score 10 including the self like',
  (SELECT engagement_score FROM public.posts WHERE id = 'p-self') = 10);

-- Flag off: nothing is promoted.
UPDATE public.app_config SET value = 'false' WHERE key = 'popular_promotion_enabled';
SELECT pg_temp.expect('flag off promotes nothing', public.promote_popular_posts() = 0);
UPDATE public.app_config SET value = 'true' WHERE key = 'popular_promotion_enabled';

-- Missing since key: nothing is promoted.
DELETE FROM public.app_config WHERE key = 'popular_promotion_since';
SELECT pg_temp.expect('missing since promotes nothing', public.promote_popular_posts() = 0);
INSERT INTO public.app_config (key, value) VALUES ('popular_promotion_since', (now() - interval '100 hours')::text);

SELECT pg_temp.expect('exactly one post is promoted on the first run', public.promote_popular_posts() = 1);
SELECT pg_temp.expect('score 10 and 48h old is promoted', pg_temp.vis('p-ten') = 'members');
SELECT pg_temp.expect('score 9 stays board', pg_temp.vis('p-nine') = 'board');
SELECT pg_temp.expect('47h59m old stays board', pg_temp.vis('p-young') = 'board');
SELECT pg_temp.expect('private stays private', pg_temp.vis('p-private') = 'private');
SELECT pg_temp.expect('members is untouched (no promoted_at)',
  pg_temp.vis('p-members') = 'members' AND (SELECT promoted_at IS NULL FROM public.posts WHERE id = 'p-members'));
SELECT pg_temp.expect('posts before the since time stay board', pg_temp.vis('p-old') = 'board');
SELECT pg_temp.expect('poodle (notice/character) post stays board', pg_temp.vis('p-poodle') = 'board');
SELECT pg_temp.expect('author own like is not counted', pg_temp.vis('p-self') = 'board');
SELECT pg_temp.expect('author own comment is not counted', pg_temp.vis('p-selfc') = 'board');
SELECT pg_temp.expect('author own reply is not counted', pg_temp.vis('p-selfr') = 'board');

SELECT pg_temp.expect('promoted_at is recorded',
  (SELECT promoted_at IS NOT NULL FROM public.posts WHERE id = 'p-ten'));
SELECT pg_temp.expect('author gets exactly one post_promoted notification with the author as actor',
  (SELECT count(*) FROM public.notifications
    WHERE type = 'post_promoted' AND post_id = 'p-ten'
      AND recipient_id = 'f2000000-0000-0000-0000-000000000000' AND actor_id = recipient_id) = 1);
SELECT pg_temp.expect('no notification for posts that were not promoted',
  (SELECT count(*) FROM public.notifications WHERE type = 'post_promoted') = 1);

-- Idempotent, and an author revert is never undone.
SELECT pg_temp.expect('second run promotes nothing', public.promote_popular_posts() = 0);
UPDATE public.posts SET visibility = 'board' WHERE id = 'p-ten';
SELECT pg_temp.expect('after the author reverts, nothing is promoted again', public.promote_popular_posts() = 0);
SELECT pg_temp.expect('reverted post stays board', pg_temp.vis('p-ten') = 'board');
SELECT pg_temp.expect('still only one notification',
  (SELECT count(*) FROM public.notifications WHERE type = 'post_promoted') = 1);

-- Callers other than service_role cannot run it.
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  PERFORM public.promote_popular_posts();
  RAISE EXCEPTION 'FAIL: authenticated was allowed to call promote_popular_posts';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok: authenticated cannot call promote_popular_posts';
END $$;
RESET ROLE;

ROLLBACK;
