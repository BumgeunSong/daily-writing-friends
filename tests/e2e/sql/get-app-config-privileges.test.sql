-- SQL test: get_app_config() (SECURITY DEFINER, reads the vault service_role_key)
-- is not executable by anon or authenticated, and stays executable by
-- service_role and its owner. Runs in a transaction and rolls back.
--
-- Run with:
--   docker exec -i supabase_db_DailyWritingFriends \
--     psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
--     < tests/e2e/sql/get-app-config-privileges.test.sql
--
-- Probes with a key that does not exist, so no secret is ever read.

BEGIN;

CREATE TEMP TABLE results (label text, ok boolean);

-- Calls get_app_config as the given role. Returns false ONLY for a privilege
-- denial (42501); any other error propagates.
CREATE FUNCTION pg_temp.can_call_as(role_name text) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('SET LOCAL ROLE %I', role_name);
  PERFORM public.get_app_config('__privilege_probe__');
  RESET ROLE;
  RETURN true;
EXCEPTION WHEN insufficient_privilege THEN
  RESET ROLE;
  RETURN false;
END $$;

CREATE FUNCTION pg_temp.assert_that(label text, cond boolean) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF;
  RAISE NOTICE 'ok: %', label;
END $$;

DO $$
BEGIN
  PERFORM pg_temp.assert_that('anon cannot call get_app_config', NOT pg_temp.can_call_as('anon'));
  PERFORM pg_temp.assert_that('authenticated cannot call get_app_config', NOT pg_temp.can_call_as('authenticated'));
  PERFORM pg_temp.assert_that('service_role can call get_app_config', pg_temp.can_call_as('service_role'));
  PERFORM pg_temp.assert_that('owner can call get_app_config', pg_temp.can_call_as('postgres'));
  PERFORM pg_temp.assert_that('PUBLIC has no EXECUTE on get_app_config',
    NOT EXISTS (
      SELECT 1 FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      WHERE p.oid = 'public.get_app_config(text)'::regprocedure AND a.grantee = 0));
END $$;

ROLLBACK;
