import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { readTrimmedEnv } from '../env';

declare const adminBrand: unique symbol;

/**
 * `requireAdmin`만 발급하는 증표. 이메일은 토큰을 Supabase에 확인해서 얻은 값이다. 요청 인자나 헤더에서 온 값이 아니다.
 * 타입 브랜드는 `as`로 위조할 수 있으므로 믿지 않는다. 발급한 객체를 모듈 안의 WeakSet에 기억해 두고
 * `assertIssuedAdminSession`이 런타임에 확인한다. 서비스 클라이언트는 이 확인을 통과해야 만들어진다.
 */
export type AdminSession = { readonly email: string; readonly [adminBrand]: true };

const issuedSessions = new WeakSet<object>();

/** 이 모듈의 `requireAdmin`이 발급한 증표가 아니면 던진다. 위조한 객체, 복사한 객체는 통과하지 못한다. */
export function assertIssuedAdminSession(session: AdminSession): void {
  if (!issuedSessions.has(session)) throw new AdminOnlyError();
}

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
  return parseAdminEmails(readTrimmedEnv('ADMIN_EMAILS'));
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
  const session = Object.freeze({ email }) as AdminSession;
  issuedSessions.add(session);
  return session;
}
