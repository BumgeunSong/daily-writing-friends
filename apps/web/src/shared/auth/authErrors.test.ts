import { describe, it, expect } from 'vitest';
import { classifyAuthError, isAlreadyRegisteredError, mapSetPasswordErrorToKorean } from './authErrors';

describe('mapSetPasswordErrorToKorean', () => {
  it('returns specific message for same_password error code', () => {
    const err = Object.assign(new Error('New password should be different from the old password.'), {
      code: 'same_password',
    });
    expect(mapSetPasswordErrorToKorean(err)).toBe(
      '이미 이 비밀번호로 등록되어 있어요. 다른 비밀번호를 시도해주세요.',
    );
  });

  it('falls back to message text when code is missing (same-password phrasing)', () => {
    const err = new Error('New password should be different from the old password.');
    expect(mapSetPasswordErrorToKorean(err)).toBe(
      '이미 이 비밀번호로 등록되어 있어요. 다른 비밀번호를 시도해주세요.',
    );
  });

  it('returns specific message for weak_password error code', () => {
    const err = Object.assign(new Error('Password is too weak'), { code: 'weak_password' });
    expect(mapSetPasswordErrorToKorean(err)).toBe(
      '비밀번호가 너무 약해요. 더 복잡한 비밀번호를 사용해주세요.',
    );
  });

  it('returns generic Korean message for unknown errors', () => {
    expect(mapSetPasswordErrorToKorean(new Error('Internal server error'))).toBe(
      '저장에 실패했습니다. 잠시 후 다시 시도해주세요.',
    );
  });

  it('returns generic message for non-Error throwables', () => {
    expect(mapSetPasswordErrorToKorean('boom')).toBe(
      '저장에 실패했습니다. 잠시 후 다시 시도해주세요.',
    );
    expect(mapSetPasswordErrorToKorean(null)).toBe(
      '저장에 실패했습니다. 잠시 후 다시 시도해주세요.',
    );
  });
});

describe('isAlreadyRegisteredError', () => {
  it('detects user_already_exists error code', () => {
    const err = Object.assign(new Error('User already registered'), {
      code: 'user_already_exists',
    });
    expect(isAlreadyRegisteredError(err)).toBe(true);
  });

  it('detects "User already registered" message', () => {
    expect(isAlreadyRegisteredError(new Error('User already registered'))).toBe(true);
  });

  it('detects "already registered" substring (case-insensitive)', () => {
    expect(isAlreadyRegisteredError(new Error('Email Already Registered'))).toBe(true);
  });

  it('returns false for unrelated errors', () => {
    expect(isAlreadyRegisteredError(new Error('Network error'))).toBe(false);
    expect(isAlreadyRegisteredError(new Error('Invalid email'))).toBe(false);
  });

  it('returns false for non-Error throwables', () => {
    expect(isAlreadyRegisteredError(null)).toBe(false);
    expect(isAlreadyRegisteredError(undefined)).toBe(false);
    expect(isAlreadyRegisteredError('boom')).toBe(false);
  });
});

describe('classifyAuthError', () => {
  it('classifies HTTP 429 as rate_limit', () => {
    expect(classifyAuthError({ status: 429, message: 'too many requests' })).toBe('rate_limit');
  });

  it('classifies over_email_send_rate_limit code as rate_limit', () => {
    expect(classifyAuthError({ status: 400, code: 'over_email_send_rate_limit', message: 'limit' })).toBe('rate_limit');
  });

  it('classifies over_request_rate_limit code as rate_limit', () => {
    expect(classifyAuthError({ status: 429, code: 'over_request_rate_limit' })).toBe('rate_limit');
  });

  it('classifies otp_expired code as invalid_or_expired (Supabase merges expired and invalid)', () => {
    expect(classifyAuthError({ status: 403, code: 'otp_expired', message: 'Token has expired or is invalid' })).toBe('invalid_or_expired');
  });

  it('classifies 403 + token-expired message as invalid_or_expired', () => {
    expect(classifyAuthError({ status: 403, message: 'Token has expired or is invalid' })).toBe('invalid_or_expired');
  });

  it('classifies 403 + token-invalid message as invalid_or_expired', () => {
    expect(classifyAuthError({ status: 403, message: 'Token is invalid' })).toBe('invalid_or_expired');
  });

  it('does NOT misclassify "Invalid login credentials" (signInWithPassword) as invalid_or_expired', () => {
    expect(classifyAuthError({ status: 400, message: 'Invalid login credentials' })).toBe('unknown');
  });

  it('falls back to unknown for everything else', () => {
    expect(classifyAuthError({ status: 500, message: 'server error' })).toBe('unknown');
    expect(classifyAuthError({})).toBe('unknown');
    expect(classifyAuthError(null)).toBe('unknown');
  });
});

describe('classifyAuthError (non-OTP kinds)', () => {
  it('classifies already-registered by code and by message', () => {
    expect(classifyAuthError({ code: 'user_already_exists' })).toBe('already_registered');
    expect(classifyAuthError(new Error('User already registered'))).toBe('already_registered');
  });

  it('classifies set-password failures', () => {
    expect(classifyAuthError({ code: 'same_password' })).toBe('same_password');
    expect(classifyAuthError(new Error('New password should be different from the old password.'))).toBe('same_password');
    expect(classifyAuthError({ code: 'weak_password' })).toBe('weak_password');
  });
});

describe('겹치는 입력에서도 호출처별 기존 우선순위를 유지한다', () => {
  it('set-password mapping ignores rate-limit status', () => {
    expect(mapSetPasswordErrorToKorean({ status: 429, code: 'weak_password' })).toBe(
      '비밀번호가 너무 약해요. 더 복잡한 비밀번호를 사용해주세요.',
    );
  });

  it('already-registered detection ignores a weak_password code', () => {
    expect(isAlreadyRegisteredError({ code: 'weak_password', message: 'User already registered' })).toBe(true);
  });
});
