import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';

declare const adminBrand: unique symbol;

/**
 * `requireAdmin`만 만들 수 있는 증표. 서비스 클라이언트는 이 증표 없이는 만들어지지 않는다.
 * 이메일은 토큰을 Supabase에 확인해서 얻은 값이다. 요청 인자나 헤더에서 온 값이 아니다.
 */
export type AdminSession = { readonly email: string; readonly [adminBrand]: true };

export function parseAdminEmails(raw: string | undefined): ReadonlySet<string> {
  return new Set(
    (raw ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email.length > 0)
  );
}

/** 요청마다 환경변수를 읽는다. 목록이 비면 아무도 admin이 아니다. */
function adminEmails(): ReadonlySet<string> {
  return parseAdminEmails(process.env.ADMIN_EMAILS);
}

/** 쓰기 도구를 등록할지 정한다. 목록이 비어 있으면 false다. */
export function hasAdminAllowlist(): boolean {
  return adminEmails().size > 0;
}

function verifiedEmailOf(authInfo: AuthInfo | undefined): string | undefined {
  const email = authInfo?.extra?.email;
  return typeof email === 'string' && email.length > 0 ? email.trim().toLowerCase() : undefined;
}

export function isAdminAuth(authInfo: AuthInfo | undefined): boolean {
  const email = verifiedEmailOf(authInfo);
  return email !== undefined && adminEmails().has(email);
}

export class AdminOnlyError extends Error {
  constructor() {
    super('Forbidden: this tool is for admins only.');
  }
}

/** 도구가 호출될 때마다 다시 확인한다. 도구 목록에서 숨기는 것만으로는 막지 않는다. */
export function requireAdmin(authInfo: AuthInfo | undefined): AdminSession {
  const email = verifiedEmailOf(authInfo);
  if (!email || !adminEmails().has(email)) throw new AdminOnlyError();
  return { email } as AdminSession;
}
