import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { readTrimmedEnv } from '../env';

function readEnv(): { url: string; anonKey: string } {
  const url = readTrimmedEnv('SUPABASE_URL');
  const anonKey = readTrimmedEnv('SUPABASE_ANON_KEY');
  if (!url || !anonKey) {
    throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY must be set');
  }
  return { url, anonKey };
}

export function getSupabaseAuthIssuer(): string {
  return `${readEnv().url.replace(/\/+$/, '')}/auth/v1`;
}

/**
 * 로그인한 사용자의 토큰으로 호출하는 클라이언트.
 * anon key는 API 게이트웨이용이고, 권한은 토큰의 auth.uid()를 보는 RLS가 정한다.
 * 요청마다 새로 만든다. 사용자 토큰을 모듈 전역에 두지 않기 위해서다.
 */
export function createUserClient(accessToken: string): SupabaseClient {
  const { url, anonKey } = readEnv();
  return createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
