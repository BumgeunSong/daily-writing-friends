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

/**
 * Single classifier for Supabase auth errors; callers map the kind to their own UI/outcome.
 *
 * already_registered: for OAuth-linked accounts Supabase still sends a verification email and
 * the link click triggers automatic identity linking, so UIs funnel the user to the verify-email
 * flow instead of blocking them.
 *
 * invalid_or_expired: Supabase merges expired and invalid OTPs into `otp_expired` (HTTP 403).
 * The message fallback requires status 403 so unrelated errors like "Invalid login credentials"
 * (signInWithPassword) are not misclassified.
 */
export function classifyAuthError(err: unknown): AuthErrorKind {
  const e = asAuthError(err);
  const status = e?.status;
  const code = e?.code ?? '';
  const message = String(e?.message ?? '');
  const lowerMessage = message.toLowerCase();

  if (code === 'user_already_exists' || lowerMessage.includes('already registered') || lowerMessage.includes('user already')) {
    return 'already_registered';
  }
  if (code === 'same_password' || lowerMessage.includes('should be different')) return 'same_password';
  if (code === 'weak_password') return 'weak_password';
  if (
    status === 429 ||
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    /rate.*limit/i.test(message)
  ) {
    return 'rate_limit';
  }
  if (code === 'otp_expired') return 'invalid_or_expired';
  if (status === 403 && /token.*(expired|invalid)|otp/i.test(message)) return 'invalid_or_expired';
  return 'unknown';
}

export function isAlreadyRegisteredError(err: unknown): boolean {
  return classifyAuthError(err) === 'already_registered';
}

export function mapSetPasswordErrorToKorean(err: unknown): string {
  switch (classifyAuthError(err)) {
    case 'same_password':
      return '이미 이 비밀번호로 등록되어 있어요. 다른 비밀번호를 시도해주세요.';
    case 'weak_password':
      return '비밀번호가 너무 약해요. 더 복잡한 비밀번호를 사용해주세요.';
    default:
      return '저장에 실패했습니다. 잠시 후 다시 시도해주세요.';
  }
}
