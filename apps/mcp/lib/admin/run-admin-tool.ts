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
 * 실패를 한 줄로 남긴다: 도구 이름과 실패 종류뿐이다.
 * 본문, 이메일, 토큰, 오류 메시지(입력값이 섞일 수 있다)는 남기지 않는다.
 */
function logFailure(tool: string, kind: string) {
  console.error(`[mcp-admin-tool] ${tool} failed: ${kind}`);
}

/**
 * 쓰기 도구의 유일한 관문이다. admin 검사를 통과한 뒤에만 service role 클라이언트를 만든다.
 * 이 파일만 `service-client`를 import할 수 있다(eslint가 강제한다).
 */
export async function runAdminTool(
  tool: string,
  extra: ToolExtra,
  work: (supabase: SupabaseClient, admin: { email: string }) => Promise<string>
) {
  try {
    const admin = requireAdmin(extra.authInfo);
    return toResult(await work(createServiceClient(admin), { email: admin.email }));
  } catch (err) {
    if (err instanceof AdminOnlyError) {
      logFailure(tool, 'forbidden');
      return toResult(err.message, true);
    }
    if (err instanceof UserError) {
      logFailure(tool, err.dbCode ? `db_error ${err.dbCode}` : 'rejected');
      return toResult(err.message, true);
    }
    logFailure(tool, `error ${err instanceof Error ? err.name : typeof err}`);
    return toResult('도구 실행에 실패했습니다.', true);
  }
}
