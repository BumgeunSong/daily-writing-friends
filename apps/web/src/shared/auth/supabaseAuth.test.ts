import { describe, it, expect, vi } from 'vitest';
import { mapToAuthUser, toVerifyErrorCode } from './supabaseAuth';

describe('mapToAuthUser', () => {
  it('maps standard Supabase user to AuthUser', () => {
    const supabaseUser = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      email: 'user@example.com',
      user_metadata: {
        full_name: 'Test User',
        avatar_url: 'https://example.com/photo.jpg',
      },
    };

    expect(mapToAuthUser(supabaseUser)).toEqual({
      uid: '550e8400-e29b-41d4-a716-446655440000',
      email: 'user@example.com',
      displayName: 'Test User',
      photoURL: 'https://example.com/photo.jpg',
    });
  });

  it('maps uid from id field', () => {
    const user = { id: 'abc-123' };
    expect(mapToAuthUser(user).uid).toBe('abc-123');
  });

  it('returns null for missing email', () => {
    const user = { id: 'abc-123' };
    expect(mapToAuthUser(user).email).toBeNull();
  });

  it('returns null for undefined email', () => {
    const user = { id: 'abc-123', email: undefined };
    expect(mapToAuthUser(user).email).toBeNull();
  });

  it('returns null for missing user_metadata', () => {
    const user = { id: 'abc-123', email: 'a@b.com' };
    expect(mapToAuthUser(user).displayName).toBeNull();
    expect(mapToAuthUser(user).photoURL).toBeNull();
  });

  it('returns null for empty user_metadata', () => {
    const user = { id: 'abc-123', user_metadata: {} };
    expect(mapToAuthUser(user).displayName).toBeNull();
    expect(mapToAuthUser(user).photoURL).toBeNull();
  });

  it('handles user_metadata with only full_name', () => {
    const user = {
      id: 'abc-123',
      user_metadata: { full_name: 'Only Name' },
    };
    expect(mapToAuthUser(user).displayName).toBe('Only Name');
    expect(mapToAuthUser(user).photoURL).toBeNull();
  });

  it('handles user_metadata with only avatar_url', () => {
    const user = {
      id: 'abc-123',
      user_metadata: { avatar_url: 'https://photo.jpg' },
    };
    expect(mapToAuthUser(user).displayName).toBeNull();
    expect(mapToAuthUser(user).photoURL).toBe('https://photo.jpg');
  });

  it('returns null when full_name is not a string (e.g. number, object, null)', () => {
    const cases: Array<unknown> = [42, null, { nested: 'object' }, true, []];
    for (const value of cases) {
      const user = { id: 'abc-123', user_metadata: { full_name: value } };
      expect(mapToAuthUser(user).displayName).toBeNull();
    }
  });

  it('returns null when avatar_url is not a string', () => {
    const user = { id: 'abc-123', user_metadata: { avatar_url: 12345 } };
    expect(mapToAuthUser(user).photoURL).toBeNull();
  });

  it('returns null for empty-string full_name (treated as missing)', () => {
    const user = { id: 'abc-123', user_metadata: { full_name: '' } };
    expect(mapToAuthUser(user).displayName).toBeNull();
  });
});

describe('toVerifyErrorCode', () => {
  it('maps rate limit and invalid/expired kinds through', () => {
    expect(toVerifyErrorCode({ status: 429 })).toBe('rate_limit');
    expect(toVerifyErrorCode({ status: 403, code: 'otp_expired' })).toBe('invalid_or_expired');
  });

  it('keeps old precedence: rate_limit wins over password kinds', () => {
    expect(toVerifyErrorCode({ status: 429, code: 'weak_password' })).toBe('rate_limit');
  });

  it('sends non-OTP kinds such as already_registered to unknown, warning on the unmapped code', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(toVerifyErrorCode({ code: 'user_already_exists', message: 'User already registered' })).toBe('unknown');
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('returns unknown without warning for code-less and null errors', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(toVerifyErrorCode(new TypeError('Failed to fetch'))).toBe('unknown');
    expect(toVerifyErrorCode(null)).toBe('unknown');
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
