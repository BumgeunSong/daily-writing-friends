import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { createUserClient } from './supabase';

export type MemberCheck =
  | { ok: true; userId: string }
  | { ok: false; reason: 'invalid_token' | 'not_member' | 'no_board_access' | 'unavailable' };

/**
 * 요청마다 부른다. 캐시하지 않아서 탈퇴나 참여 상실이 바로 반영된다.
 * 1. Auth 서버에 토큰을 확인한다. 탈퇴(auth 계정 삭제)와 세션 폐기가 여기서 걸린다.
 * 2. users 행이 있는지 확인한다.
 * 3. 참여한 기수가 하나라도 있는지 확인한다. 웹 앱은 처음 로그인한 Google 계정에도 users 행을 만들기 때문에
 *    매글프 가입 이메일과 일치하지 않는 계정은 2번이 아니라 여기서 걸린다.
 */
export async function checkMember(accessToken: string): Promise<MemberCheck> {
  const supabase = createUserClient(accessToken);

  const { data: userData, error: userError } = await supabase.auth.getUser(accessToken);
  if (userError || !userData.user) {
    // 5xx나 네트워크 오류를 "토큰 불량"으로 뭉개지 않는다.
    return userError && (userError.status ?? 0) >= 500
      ? { ok: false, reason: 'unavailable' }
      : { ok: false, reason: 'invalid_token' };
  }
  const userId = userData.user.id;

  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select('id')
    .eq('id', userId)
    .maybeSingle();
  if (profileError) return { ok: false, reason: 'unavailable' };
  if (!profile) return { ok: false, reason: 'not_member' };

  const { data: permissions, error: permissionError } = await supabase
    .from('user_board_permissions')
    .select('board_id')
    .eq('user_id', userId)
    .in('permission', ['read', 'write'])
    .limit(1);
  if (permissionError) return { ok: false, reason: 'unavailable' };
  if (!permissions || permissions.length === 0) return { ok: false, reason: 'no_board_access' };

  return { ok: true, userId };
}

function readClientId(accessToken: string): string | undefined {
  const payload = accessToken.split('.')[1];
  if (!payload) return undefined;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof claims.client_id === 'string' ? claims.client_id : undefined;
  } catch {
    return undefined;
  }
}

/**
 * withMcpAuth의 verifyToken. undefined를 돌려주면 401이다.
 * 서명 검증은 getUser가 Auth 서버에 맡긴다.
 * OAuth 클라이언트가 받은 토큰(client_id 클레임)만 받는다. 웹 앱 세션 토큰은 거부한다.
 */
export async function verifyMcpToken(
  _req: Request,
  bearerToken?: string
): Promise<AuthInfo | undefined> {
  if (!bearerToken) return undefined;

  const clientId = readClientId(bearerToken);
  if (!clientId) {
    console.warn('[mcp-auth] rejected: token has no client_id (not issued through OAuth)');
    return undefined;
  }

  const member = await checkMember(bearerToken);
  if (!member.ok) {
    console.warn(`[mcp-auth] rejected: ${member.reason}`);
    if (member.reason === 'unavailable') throw new Error('Auth backend unavailable');
    return undefined;
  }

  return {
    token: bearerToken,
    clientId,
    scopes: [],
    extra: { userId: member.userId },
  };
}
