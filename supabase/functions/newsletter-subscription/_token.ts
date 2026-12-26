// 뉴스레터 동의/수신 거부 링크의 서명 토큰. Supabase, fetch, env 를 읽지 않는다.
//
// 형식: base64url(payload JSON) + '.' + base64url(HMAC-SHA256(secret, base64url(payload)))
// payload: { u: 사용자 id, p: 용도, e?: 만료 시각(초), r?: 이메일 변경 요청 id }
// 이메일 주소는 담지 않는다. 토큰이 새어도 주소가 드러나지 않는다.
// 발송 도구(후속 이슈)가 같은 파일로 토큰을 만든다.

export type TokenPurpose = 'consent' | 'unsubscribe' | 'email_change';

/** 동의 링크는 오래 받아 둔 메일에서도 열려야 한다. 비활성 회원에게 한 번 보내는 메일이라 1년으로 둔다. */
export const CONSENT_TOKEN_TTL_SECONDS = 365 * 24 * 60 * 60;

/** 확인 메일은 받은 날 바로 누르는 메일이라 동의 링크보다 훨씬 짧게 둔다. */
export const EMAIL_CHANGE_TOKEN_TTL_SECONDS = 3 * 24 * 60 * 60;

export type VerifyResult =
  | { ok: true; userId: string; purpose: 'consent' | 'unsubscribe' }
  | { ok: true; userId: string; purpose: 'email_change'; requestId: string }
  | { ok: false; reason: 'malformed' | 'bad_signature' | 'expired' | 'wrong_purpose' };

/** 사용자 id는 uuid다. 서명된 값이라도 형식이 다르면 DB에 넘기지 않는다. */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) return null;
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  try {
    return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function importKey(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}

export async function signToken(
  input: { userId: string; purpose: TokenPurpose; expiresAtSeconds?: number; requestId?: string },
  secret: string,
): Promise<string> {
  const payload: Record<string, unknown> = { u: input.userId, p: input.purpose };
  if (input.expiresAtSeconds !== undefined) payload.e = input.expiresAtSeconds;
  if (input.requestId !== undefined) payload.r = input.requestId;
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign('HMAC', await importKey(secret, 'sign'), encoder.encode(body));
  return `${body}.${toBase64Url(new Uint8Array(signature))}`;
}

export function signConsentToken(userId: string, secret: string, nowSeconds: number): Promise<string> {
  return signToken({ userId, purpose: 'consent', expiresAtSeconds: nowSeconds + CONSENT_TOKEN_TTL_SECONDS }, secret);
}

/** 요청 id 를 담아서, 주소를 바꿔 다시 요청하면 이전 메일의 링크는 다른 주소를 확인하지 못한다. */
export function signEmailChangeToken(userId: string, requestId: string, secret: string, nowSeconds: number): Promise<string> {
  return signToken(
    { userId, purpose: 'email_change', requestId, expiresAtSeconds: nowSeconds + EMAIL_CHANGE_TOKEN_TTL_SECONDS },
    secret,
  );
}

/** 수신 거부 토큰은 만료가 없다. 법적으로 언제든 거부할 수 있어야 한다. */
export function signUnsubscribeToken(userId: string, secret: string): Promise<string> {
  return signToken({ userId, purpose: 'unsubscribe' }, secret);
}

/**
 * 서명을 먼저 확인한 뒤에만 payload 를 읽는다.
 * crypto.subtle.verify 는 상수 시간으로 비교한다.
 * expectedPurpose 가 있으면 다른 용도의 토큰을 거부한다.
 */
export async function verifyToken(
  token: string,
  secret: string,
  nowSeconds: number,
  expectedPurpose?: TokenPurpose,
): Promise<VerifyResult> {
  const parts = token.split('.');
  if (parts.length !== 2) return { ok: false, reason: 'malformed' };
  const [body, signaturePart] = parts;
  const signature = fromBase64Url(signaturePart);
  if (!body || !signature) return { ok: false, reason: 'malformed' };

  const valid = await crypto.subtle.verify('HMAC', await importKey(secret, 'verify'), signature, encoder.encode(body));
  if (!valid) return { ok: false, reason: 'bad_signature' };

  const bodyBytes = fromBase64Url(body);
  if (!bodyBytes) return { ok: false, reason: 'malformed' };
  let payload: unknown;
  try {
    payload = JSON.parse(decoder.decode(bodyBytes));
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (typeof payload !== 'object' || payload === null) return { ok: false, reason: 'malformed' };
  const { u, p, e, r } = payload as Record<string, unknown>;
  if (typeof u !== 'string' || !UUID_PATTERN.test(u)) return { ok: false, reason: 'malformed' };
  if (p !== 'consent' && p !== 'unsubscribe' && p !== 'email_change') return { ok: false, reason: 'malformed' };

  if (expectedPurpose !== undefined && p !== expectedPurpose) return { ok: false, reason: 'wrong_purpose' };

  if (p === 'consent' || p === 'email_change') {
    // 만료 없는 동의, 확인 토큰은 만들지 않는다. 있으면 형식 오류로 본다.
    if (typeof e !== 'number' || !Number.isFinite(e)) return { ok: false, reason: 'malformed' };
    if (nowSeconds >= e) return { ok: false, reason: 'expired' };
  }

  if (p === 'email_change') {
    if (typeof r !== 'string' || !UUID_PATTERN.test(r)) return { ok: false, reason: 'malformed' };
    return { ok: true, userId: u, purpose: p, requestId: r };
  }

  return { ok: true, userId: u, purpose: p };
}
