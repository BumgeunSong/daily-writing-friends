import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { readTrimmedEnv } from '../env';
import { assertIssuedAdminSession, type AdminSession } from './admin';

/**
 * 쓰기 도구 전용 service role 클라이언트. RLS를 우회한다.
 * 읽기 경로(`lib/app`)는 이 모듈을 import하지 않는다(eslint가 막는다).
 * `AdminSession`은 `requireAdmin`을 통과해야 얻으므로 admin 검사 전에는 클라이언트를 만들 수 없다.
 * 요청마다 새로 만든다. 키를 담은 클라이언트를 모듈 전역에 두지 않는다.
 */
export function createServiceClient(admin: AdminSession): SupabaseClient {
  assertIssuedAdminSession(admin);
  const url = readTrimmedEnv('SUPABASE_URL');
  const serviceRoleKey = readTrimmedEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set for admin tools');
  }
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
