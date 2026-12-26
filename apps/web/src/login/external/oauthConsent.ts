import { getSupabaseClient } from '@/shared/external/supabaseClient';
import { BoardPermission } from '@/user/model/User';

export interface ConsentRequest {
  authorizationId: string;
  clientName: string;
  redirectUri: string;
  scopes: string[];
  accountEmail: string;
}

export type ConsentLookup =
  | { kind: 'consent'; request: ConsentRequest }
  /** 이미 동의한 클라이언트는 승인 화면 없이 바로 돌려보낸다. */
  | { kind: 'redirect'; url: string };

export async function fetchConsentRequest(authorizationId: string): Promise<ConsentLookup> {
  const { data, error } = await getSupabaseClient().auth.oauth.getAuthorizationDetails(authorizationId);
  if (error) throw error;
  if (!data) throw new Error('승인 요청 정보를 받지 못했어요.');
  if (!('authorization_id' in data)) return { kind: 'redirect', url: data.redirect_url };

  return {
    kind: 'consent',
    request: {
      authorizationId: data.authorization_id,
      clientName: data.client.name,
      redirectUri: data.redirect_uri,
      scopes: data.scope.split(' ').filter(Boolean),
      accountEmail: data.user.email,
    },
  };
}

/**
 * 매글프 참여자인지 본다. 웹 앱은 처음 로그인한 Google 계정에도 users 행을 만들기 때문에
 * users 행이 아니라 기수 참여 기록(user_board_permissions)으로 판단한다. MCP 서버도 같은 기준이다.
 */
export async function fetchIsBoardMember(userId: string): Promise<boolean> {
  const { data, error } = await getSupabaseClient()
    .from('user_board_permissions')
    .select('board_id')
    .eq('user_id', userId)
    .in('permission', [BoardPermission.READ, BoardPermission.WRITE])
    .limit(1);
  if (error) throw error;
  return data.length > 0;
}

/** 승인과 거부 모두 클라이언트로 돌아갈 redirect URL을 돌려준다. */
export async function submitConsentDecision(
  authorizationId: string,
  decision: 'approve' | 'deny'
): Promise<string> {
  const { oauth } = getSupabaseClient().auth;
  const { data, error } =
    decision === 'approve'
      ? await oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
      : await oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
  if (error) throw error;
  if (!data) throw new Error('결과를 받지 못했어요.');
  return data.redirect_url;
}
