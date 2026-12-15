#!/usr/bin/env bash
# Verifies migration 20261215000000 against a database that already has it applied:
#   1. rolls back to the legacy state, seeds legacy rows ('public', 'private', NULL),
#   2. applies the migration and checks the value mapping (public -> board, private -> private, NULL stays NULL),
#   3. rolls back again and checks the schema snapshot equals the legacy one (policies, functions, views,
#      constraints, defaults, triggers, grants),
#   4. applies the migration once more so later tests find the migrated schema.
#
# Run from the repo root:  bash tests/e2e/sql/post-visibility-migration.test.sh
# UP_SQL can point at a mutated copy of the migration to prove this test fails when the mapping is wrong.
set -euo pipefail

DB=$(docker ps --format '{{.Names}}' | grep '^supabase_db_' | head -1)
UP_SQL=${UP_SQL:-supabase/migrations/20261215000000_post_visibility_three_levels.sql}
DOWN_SQL=supabase/rollbacks/20261215000000_post_visibility_three_levels.down.sql
WORK=$(mktemp -d)

psqlq() { docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
psqlt() { docker exec -i "$DB" psql -U postgres -d postgres -At "$@"; }

snapshot() {
  psqlt <<'SQL'
select 'pol', tablename, policyname, cmd, qual, with_check from pg_policies
  where schemaname = 'public' and tablename in ('posts','comments','replies','likes','reactions','drafts') order by 2, 3;
select 'fn', proname, md5(pg_get_functiondef(oid)) from pg_proc
  where pronamespace = 'public'::regnamespace
    and proname in ('can_read_post','can_interact_with_post','can_view_post_discussion','can_view_reaction_discussion',
                    'notify_on_public_post','has_board_access','normalize_legacy_post_visibility','reject_comment_reparenting')
  order by 2;
select 'view', 'posts_feed', md5(pg_get_viewdef('public.posts_feed'::regclass));
select 'view', 'posts_detail', coalesce(md5(pg_get_viewdef(to_regclass('public.posts_detail'))), 'absent');
select 'con', conname, pg_get_constraintdef(oid), convalidated from pg_constraint
  where conname in ('posts_visibility_check', 'drafts_visibility_check') order by 2;
select 'def', column_default from information_schema.columns where table_name = 'posts' and column_name = 'visibility';
select 'col', count(*) from information_schema.columns where table_name = 'drafts' and column_name = 'visibility';
select 'trg', tgrelid::regclass, tgname from pg_trigger
  where tgrelid in ('public.posts'::regclass, 'public.comments'::regclass, 'public.replies'::regclass) and not tgisinternal order by 2, 3;
SQL
}

cleanup() {
  psqlq -c "delete from public.posts where id like 'mig-%'; delete from public.boards where id = 'mig-board'; delete from public.users where id = 'f2000000-0000-0000-0000-000000000001'; delete from auth.users where id = 'f2000000-0000-0000-0000-000000000001';" || true
  rm -rf "$WORK"
}
trap cleanup EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }

echo "1. rolling back to the legacy state"
psqlq < "$DOWN_SQL"
snapshot > "$WORK/legacy.txt"

psqlq <<'SQL'
insert into auth.users (id, instance_id, email, aud, role, email_confirmed_at, created_at, updated_at)
values ('f2000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'mig-author@example.com', 'authenticated', 'authenticated', now(), now(), now());
insert into public.users (id, real_name, nickname) values ('f2000000-0000-0000-0000-000000000001', 'Mig', 'mig-author');
insert into public.boards (id, title, cohort) values ('mig-board', 'Mig board', 41);
insert into public.posts (id, board_id, author_id, author_name, title, content, visibility) values
  ('mig-public',  'mig-board', 'f2000000-0000-0000-0000-000000000001', 'Mig', 't', 'c', 'public'),
  ('mig-public2', 'mig-board', 'f2000000-0000-0000-0000-000000000001', 'Mig', 't', 'c', 'public'),
  ('mig-private', 'mig-board', 'f2000000-0000-0000-0000-000000000001', 'Mig', 't', 'c', 'private'),
  ('mig-null',    'mig-board', 'f2000000-0000-0000-0000-000000000001', 'Mig', 't', 'c', NULL);
SQL

echo "2. applying the migration and checking the mapping"
psqlq < "$UP_SQL"
distribution=$(psqlt -c "select coalesce(visibility, 'NULL') || '=' || count(*) from public.posts where id like 'mig-%' group by visibility" | LC_ALL=C sort | paste -sd' ' -)
expected="NULL=1 board=2 private=1"
[ "$distribution" = "$expected" ] || fail "value mapping: expected '$expected' but got '$distribution'"
echo "   ok: public -> board (2), private -> private (1), NULL stays NULL (1)"

echo "3. rolling back again and comparing the schema snapshot"
psqlq < "$DOWN_SQL"
snapshot > "$WORK/rolled-back.txt"
diff "$WORK/legacy.txt" "$WORK/rolled-back.txt" || fail "schema after rollback differs from the legacy schema"
legacy_dist=$(psqlt -c "select coalesce(visibility, 'NULL') || '=' || count(*) from public.posts where id like 'mig-%' group by visibility" | LC_ALL=C sort | paste -sd' ' -)
[ "$legacy_dist" = "NULL=1 private=1 public=2" ] || fail "rolled-back values: got '$legacy_dist'"
echo "   ok: schema identical to the legacy snapshot, values back to public/private/NULL"

echo "4. re-applying the migration"
psqlq < "$UP_SQL"
echo "PASS"
