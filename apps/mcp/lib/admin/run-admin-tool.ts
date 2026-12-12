import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AdminOnlyError, requireAdmin } from './admin';
import { UserError } from './notice-plans';
import { createServiceClient } from './service-client';

export type ToolExtra = { authInfo?: AuthInfo };

const toResult = (text: string, isError = false) => ({
  content: [{ type: 'text' as const, text }],
  ...(isError ? { isError: true } : {}),
});

/**
 * 쓰기 도구의 공통 관문. admin 검사를 통과한 뒤에만 service role 클라이언트를 만든다.
 * 오류 문구에는 입력 본문을 넣지 않고, 서버 로그에도 본문이나 인자를 남기지 않는다.
 */
export async function runAdminTool(
  extra: ToolExtra,
  work: (supabase: SupabaseClient) => Promise<string>
) {
  try {
    const admin = requireAdmin(extra.authInfo);
    return toResult(await work(createServiceClient(admin)));
  } catch (err) {
    if (err instanceof AdminOnlyError || err instanceof UserError) return toResult(err.message, true);
    console.error('[mcp-admin-tool] failed');
    return toResult('도구 실행에 실패했습니다.', true);
  }
}
