const SCOPE_LABELS: Record<string, string> = {
  openid: '내 매글프 계정 확인',
  email: '이메일 주소 확인',
  profile: '이름과 프로필 사진 확인',
};

/** 알려진 scope는 쉬운 말로 바꾸고, 모르는 scope는 이름 그대로 보여 준다. */
export function describeScopes(scopes: string[]): string[] {
  return scopes.map((scope) => SCOPE_LABELS[scope] ?? scope);
}

/** 승인 화면에 보여 줄 "어디로 돌아가는지". 클라이언트 이름은 누구나 지을 수 있어서 도메인이 신뢰 단서다. */
export function redirectHost(redirectUri: string): string {
  try {
    return new URL(redirectUri).host;
  } catch {
    return redirectUri;
  }
}

/** Supabase가 돌려준 redirect_url로 이동하기 전 검사. javascript: 같은 스킴으로 이동하지 않는다. */
export function isSafeRedirectUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * 알려진 클라이언트의 리다이렉트 호스트. https일 때만 인정한다.
 * Claude: https://claude.ai/api/mcp/auth_callback, https://claude.com/api/mcp/auth_callback
 * ChatGPT: https://chatgpt.com/connector_platform_oauth_redirect (커넥터별 /connector/oauth/{id} 형태도 있음)
 * 클라이언트 이름은 동적 등록이라 누구나 지을 수 있어서 이름이 아니라 호스트로만 판단한다.
 */
const KNOWN_CLIENT_HOSTS: Record<string, string> = {
  'claude.ai': 'Claude',
  'claude.com': 'Claude',
  'chatgpt.com': 'ChatGPT',
};

export type RedirectTrust =
  /** 알려진 클라이언트의 주소 */
  | { kind: 'known'; host: string; product: string }
  /** https 또는 loopback http지만 알려진 주소가 아니다. 경고를 보여 준다. */
  | { kind: 'unknown'; host: string }
  /** 웹 주소가 아니라 승인 뒤 돌아갈 수 없다. 승인 전에 막는다. */
  | { kind: 'unsupported'; scheme: string };

export function classifyRedirect(redirectUri: string): RedirectTrust {
  let url: URL;
  try {
    url = new URL(redirectUri);
  } catch {
    return { kind: 'unsupported', scheme: '' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { kind: 'unsupported', scheme: url.protocol.replace(/:$/, '') };
  }
  const product = url.protocol === 'https:' ? KNOWN_CLIENT_HOSTS[url.hostname] : undefined;
  return product ? { kind: 'known', host: url.host, product } : { kind: 'unknown', host: url.host };
}

const MAX_CLIENT_NAME_LENGTH = 40;
const UNNAMED_CLIENT = '이름 없는 앱';

/**
 * 제어 문자(Cc)와 서식 문자(Cf)를 지운다. 서식 문자에는 글자 방향을 뒤집는 bidi 제어(U+202E 등)와
 * 폭 없는 공백(U+200B 등)이 들어 있어, 이름이 다르게 읽히거나 눈에 안 보이는 글자로 속일 수 있다.
 */
function stripInvisibleCharacters(text: string): string {
  return text.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim();
}

/** 이름은 누구나 길게 지을 수 있다. 눈에 안 보이는 글자를 지우고, 제목을 채워 호스트를 밀어내지 못하게 자른다. */
export function truncateClientName(name: string): string {
  const cleaned = stripInvisibleCharacters(name);
  if (cleaned === '') return UNNAMED_CLIENT;
  const chars = Array.from(cleaned);
  return chars.length <= MAX_CLIENT_NAME_LENGTH
    ? cleaned
    : `${chars.slice(0, MAX_CLIENT_NAME_LENGTH).join('')}…`;
}

const SESSION_EXPIRED = '로그인이 만료됐어요. 다시 로그인한 뒤 시도해 주세요.';
const REQUEST_EXPIRED = '승인 요청이 만료됐거나 이미 처리됐어요. 연결하려던 앱에서 다시 시도해 주세요.';
const GENERIC = '처리하지 못했어요. 잠시 후 다시 시도해 주세요.';

/** Supabase가 영어로 주는 에러를 사용자에게 보여 줄 한국어로 바꾼다. 원문은 노출하지 않는다. */
export function toKoreanConsentError(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (code === 'session_not_found' || code === 'no_authorization' || /session missing/i.test(message ?? '')) {
    return SESSION_EXPIRED;
  }
  if (
    code === 'oauth_authorization_not_found' ||
    code === 'validation_failed' ||
    /authorization (request )?(not found|cannot be processed|expired)/i.test(message ?? '')
  ) {
    return REQUEST_EXPIRED;
  }
  return GENERIC;
}

/** 승인 결과를 들고 클라이언트 앱으로 돌아간다. 안전하지 않은 주소면 이동하지 않고 에러를 던진다. */
export function leaveTo(url: string): void {
  if (!isSafeRedirectUrl(url)) throw new Error('돌아갈 주소가 올바르지 않아요.');
  window.location.assign(url);
}
