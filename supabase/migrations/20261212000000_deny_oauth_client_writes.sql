-- OAuth(MCP 등 외부 앱) 토큰의 쓰기를 DB에서 막는다.
--
-- Supabase OAuth 서버가 발급한 액세스 토큰은 사용자의 일반 세션 토큰과 똑같이
-- role=authenticated 로 PostgREST/Storage 에 통한다. 읽기 전용 scope 가 없어서,
-- 허용된 외부 앱이 MCP 를 거치지 않고 anon key + 토큰으로 글/댓글/프로필을 고치거나 지울 수 있었다.
--
-- OAuth 토큰에는 client_id 클레임이 있고 웹 앱 세션 토큰에는 없다.
-- 쓰기(INSERT/UPDATE/DELETE) 때 client_id 가 있으면 거부하는 RESTRICTIVE 정책을 모든 테이블에 건다.
-- RESTRICTIVE 정책은 기존 PERMISSIVE 정책과 AND 로 합쳐지므로 기존 규칙은 그대로 두고 조건만 하나 더한다.
--
-- service_role 은 RLS 를 우회하므로 영향이 없다(Edge Function, admin 앱, 후속 MCP 쓰기 도구).
-- GoTrue 엔드포인트(PUT /auth/v1/user 등)는 RLS 밖이라 이 정책으로 막을 수 없다.

-- 한 테이블에 세 정책을 건다. 다시 불러도 안전하다(멱등).
CREATE OR REPLACE FUNCTION public.deny_oauth_client_writes(p_table regclass)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  EXECUTE format('DROP POLICY IF EXISTS oauth_clients_cannot_insert ON %s', p_table);
  EXECUTE format(
    'CREATE POLICY oauth_clients_cannot_insert ON %s AS RESTRICTIVE FOR INSERT
       WITH CHECK (((SELECT auth.jwt()) ->> ''client_id'') IS NULL)', p_table);

  EXECUTE format('DROP POLICY IF EXISTS oauth_clients_cannot_update ON %s', p_table);
  EXECUTE format(
    'CREATE POLICY oauth_clients_cannot_update ON %s AS RESTRICTIVE FOR UPDATE
       USING (((SELECT auth.jwt()) ->> ''client_id'') IS NULL)
       WITH CHECK (((SELECT auth.jwt()) ->> ''client_id'') IS NULL)', p_table);

  EXECUTE format('DROP POLICY IF EXISTS oauth_clients_cannot_delete ON %s', p_table);
  EXECUTE format(
    'CREATE POLICY oauth_clients_cannot_delete ON %s AS RESTRICTIVE FOR DELETE
       USING (((SELECT auth.jwt()) ->> ''client_id'') IS NULL)', p_table);
END;
$$;

-- 가드가 있어야 하는데 없는 테이블 목록. 새 테이블을 만든 마이그레이션이 이 함수를 부르지 않으면
-- 여기에 나타나고, CI 검사(tests/e2e/sql/oauth-write-guard.test.sql)가 실패한다.
-- 대상: public 의 모든 RLS 테이블 + 쓰기 정책이 있는 storage 테이블.
CREATE OR REPLACE FUNCTION public.tables_missing_oauth_write_guard()
RETURNS TABLE (table_name text)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  WITH targets AS (
    SELECT c.oid, n.nspname AS schema_name, c.relname AS rel_name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p')
      AND c.relispartition = false
      AND (
        (n.nspname = 'public' AND c.relrowsecurity)
        OR (n.nspname = 'storage' AND EXISTS (
          SELECT 1 FROM pg_policies p
          WHERE p.schemaname = n.nspname AND p.tablename = c.relname
            AND p.cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
        ))
      )
  )
  SELECT t.schema_name || '.' || t.rel_name
  FROM targets t
  WHERE (
    SELECT count(*) FROM pg_policies p
    WHERE p.schemaname = t.schema_name AND p.tablename = t.rel_name
      AND p.permissive = 'RESTRICTIVE'
      AND (
        (p.policyname = 'oauth_clients_cannot_insert' AND p.cmd = 'INSERT')
        OR (p.policyname = 'oauth_clients_cannot_update' AND p.cmd = 'UPDATE')
        OR (p.policyname = 'oauth_clients_cannot_delete' AND p.cmd = 'DELETE')
      )
  ) < 3
  ORDER BY 1;
$$;

REVOKE ALL ON FUNCTION public.deny_oauth_client_writes(regclass) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tables_missing_oauth_write_guard() FROM PUBLIC, anon, authenticated;

-- 지금 있는 모든 대상 테이블에 적용한다. 목록을 손으로 적지 않아서 빠지는 테이블이 없다.
DO $$
DECLARE
  v_rel regclass;
  v_name text;
BEGIN
  FOR v_name IN
    SELECT c.oid::regclass::text
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p')
      AND c.relispartition = false
      AND (
        (n.nspname = 'public' AND c.relrowsecurity)
        OR (n.nspname = 'storage' AND EXISTS (
          SELECT 1 FROM pg_policies p
          WHERE p.schemaname = n.nspname AND p.tablename = c.relname
            AND p.cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
        ))
      )
  LOOP
    v_rel := v_name::regclass;
    PERFORM public.deny_oauth_client_writes(v_rel);
  END LOOP;
END;
$$;
