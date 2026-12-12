import { describe, expect, it } from 'vitest';
import { describeScopes, isSafeRedirectUrl, redirectHost } from './oauthConsent';

describe('describeScopes', () => {
  it('translates known scopes and keeps unknown ones as-is', () => {
    expect(describeScopes(['openid', 'email', 'custom:read'])).toEqual([
      '내 매글프 계정 확인',
      '이메일 주소 확인',
      'custom:read',
    ]);
  });

  it('returns an empty list when no scope was requested', () => {
    expect(describeScopes([])).toEqual([]);
  });
});

describe('redirectHost', () => {
  it('shows only host (and port) of the redirect URI', () => {
    expect(redirectHost('https://claude.ai/api/mcp/auth_callback')).toBe('claude.ai');
    expect(redirectHost('http://localhost:6274/oauth/callback')).toBe('localhost:6274');
  });

  it('falls back to the raw value when it is not a URL', () => {
    expect(redirectHost('not a url')).toBe('not a url');
  });
});

describe('isSafeRedirectUrl', () => {
  it('accepts http(s) only', () => {
    expect(isSafeRedirectUrl('https://claude.ai/cb?code=1&state=2')).toBe(true);
    expect(isSafeRedirectUrl('http://localhost:6274/cb')).toBe(true);
    expect(isSafeRedirectUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeRedirectUrl('data:text/html,hi')).toBe(false);
    expect(isSafeRedirectUrl('custom-scheme://cb')).toBe(false);
    expect(isSafeRedirectUrl('')).toBe(false);
  });
});
