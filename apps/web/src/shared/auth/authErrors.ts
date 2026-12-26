interface SupabaseAuthErrorLike {
  status?: number;
  code?: string;
  message?: string;
}

export type AuthErrorKind =
  | 'already_registered'
  | 'same_password'
  | 'weak_password'
  | 'rate_limit'
  | 'invalid_or_expired'
  | 'unknown';

function asAuthError(err: unknown): SupabaseAuthErrorLike | null {
  if (!err || typeof err !== 'object') return null;
  return err as SupabaseAuthErrorLike;
}

interface ParsedAuthError {
  status?: number;
  code: string;
  message: string;
  lowerMessage: string;
}

function parseAuthError(err: unknown): ParsedAuthError {
  const e = asAuthError(err);
  const message = String(e?.message ?? '');
  return { status: e?.status, code: e?.code ?? '', message, lowerMessage: message.toLowerCase() };
}

/**
 * Why `invalid_or_expired` requires status 403 for the message fallback: Supabase merges expired and
 * invalid OTPs into `otp_expired`, and unrelated errors like "Invalid login credentials"
 * (signInWithPassword) must not be misclassified.
 *
 * Why `already_registered` matters: for OAuth-linked accounts Supabase still sends a verification
 * email and the link click triggers automatic identity linking, so UIs funnel the user to the
 * verify-email flow instead of blocking them.
 */
const AUTH_ERROR_RULES: Record<Exclude<AuthErrorKind, 'unknown'>, (e: ParsedAuthError) => boolean> = {
  rate_limit: (e) =>
    e.status === 429 ||
    e.code === 'over_email_send_rate_limit' ||
    e.code === 'over_request_rate_limit' ||
    /rate.*limit/i.test(e.message),
  invalid_or_expired: (e) =>
    e.code === 'otp_expired' || (e.status === 403 && /token.*(expired|invalid)|otp/i.test(e.message)),
  already_registered: (e) =>
    e.code === 'user_already_exists' ||
    e.lowerMessage.includes('already registered') ||
    e.lowerMessage.includes('user already'),
  same_password: (e) => e.code === 'same_password' || e.lowerMessage.includes('should be different'),
  weak_password: (e) => e.code === 'weak_password',
};

const RULE_ORDER = Object.keys(AUTH_ERROR_RULES) as Exclude<AuthErrorKind, 'unknown'>[];

/**
 * Each caller asks only about the kinds it cares about, so a rule never hides another caller's kind
 * when one error matches several rules.
 */
export function isAuthError(err: unknown, kind: Exclude<AuthErrorKind, 'unknown'>): boolean {
  return AUTH_ERROR_RULES[kind](parseAuthError(err));
}

/** First matching kind in rule order (rate_limit, invalid_or_expired, ...). */
export function classifyAuthError(err: unknown): AuthErrorKind {
  const kind = RULE_ORDER.find((k) => isAuthError(err, k));
  return kind ?? 'unknown';
}

export function isAlreadyRegisteredError(err: unknown): boolean {
  return isAuthError(err, 'already_registered');
}

export function mapSetPasswordErrorToKorean(err: unknown): string {
  if (isAuthError(err, 'same_password')) {
    return '이미 이 비밀번호로 등록되어 있어요. 다른 비밀번호를 시도해주세요.';
  }
  if (isAuthError(err, 'weak_password')) {
    return '비밀번호가 너무 약해요. 더 복잡한 비밀번호를 사용해주세요.';
  }
  return '저장에 실패했습니다. 잠시 후 다시 시도해주세요.';
}
