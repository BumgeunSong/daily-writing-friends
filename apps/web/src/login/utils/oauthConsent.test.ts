import { describe, expect, it } from 'vitest';
import {
  classifyRedirect,
  describeScopes,
  isSafeRedirectUrl,
  redirectHost,
  toKoreanConsentError,
  truncateClientName,
} from './oauthConsent';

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

describe('classifyRedirect', () => {
  it('recognises the redirect hosts of Claude and ChatGPT over https', () => {
    expect(classifyRedirect('https://claude.ai/api/mcp/auth_callback')).toEqual({ kind: 'known', host: 'claude.ai', product: 'Claude' });
    expect(classifyRedirect('https://claude.com/api/mcp/auth_callback')).toEqual({ kind: 'known', host: 'claude.com', product: 'Claude' });
    expect(classifyRedirect('https://chatgpt.com/connector_platform_oauth_redirect')).toEqual({ kind: 'known', host: 'chatgpt.com', product: 'ChatGPT' });
  });

  it('does not trust look-alike hosts, subdomain tricks, or plain http', () => {
    expect(classifyRedirect('https://claude.ai.evil.example/cb').kind).toBe('unknown');
    expect(classifyRedirect('https://evil.example/claude.ai').kind).toBe('unknown');
    expect(classifyRedirect('https://notclaude.ai/cb').kind).toBe('unknown');
    expect(classifyRedirect('http://claude.ai/cb').kind).toBe('unknown');
    expect(classifyRedirect('https://claude.ai@evil.example/cb')).toEqual({ kind: 'unknown', host: 'evil.example' });
  });

  it('treats loopback http as unknown but supported', () => {
    expect(classifyRedirect('http://localhost:6274/cb')).toEqual({ kind: 'unknown', host: 'localhost:6274' });
  });

  it('flags custom schemes as unsupported so approval can be blocked up front', () => {
    expect(classifyRedirect('cursor://anysphere.cursor-retrieval/oauth/callback')).toEqual({ kind: 'unsupported', scheme: 'cursor' });
    expect(classifyRedirect('not a url')).toEqual({ kind: 'unsupported', scheme: '' });
  });
});

describe('truncateClientName', () => {
  it('keeps short names and trims whitespace', () => {
    expect(truncateClientName('  Claude  ')).toBe('Claude');
  });

  it('cuts long names with an ellipsis without splitting characters', () => {
    const long = '가'.repeat(100);
    const result = truncateClientName(long);
    expect(Array.from(result)).toHaveLength(41);
    expect(result.endsWith('…')).toBe(true);
  });
});

describe('truncateClientName invisible characters', () => {
  it('removes bidi override and isolate characters that can reorder the displayed name', () => {
    expect(truncateClientName('\u202Eevil\u202C name')).toBe('evil name');
    expect(truncateClientName('a\u2066b\u2069c\u202Ad\u202Be\u200Ef\u200Fg')).toBe('abcdefg');
  });

  it('removes zero-width and other format characters', () => {
    expect(truncateClientName('Cl\u200Baude\u200C\uFEFF\u2060')).toBe('Claude');
    expect(truncateClientName('Clau\u00ADde')).toBe('Claude');
  });

  it('removes control characters and collapses whitespace', () => {
    expect(truncateClientName('Claude\u0000\u0007\n\t  app')).toBe('Claude app');
  });

  it('falls back to a placeholder when nothing visible is left', () => {
    expect(truncateClientName('\u202E\u200B\uFEFF  ')).toBe('이름 없는 앱');
    expect(truncateClientName('')).toBe('이름 없는 앱');
  });

  it('counts the length after cleaning, not before', () => {
    const padded = `${'\u200B'.repeat(100)}${'가'.repeat(10)}`;
    expect(truncateClientName(padded)).toBe('가'.repeat(10));
  });
});

describe('toKoreanConsentError', () => {
  it('translates known Supabase errors', () => {
    expect(toKoreanConsentError({ message: 'Auth session missing!' })).toContain('로그인이 만료');
    expect(toKoreanConsentError({ message: 'authorization request cannot be processed' })).toContain('이미 처리');
    expect(toKoreanConsentError({ code: 'oauth_authorization_not_found', message: 'authorization not found' })).toContain('만료');
  });

  it('never leaks an English message for unknown errors', () => {
    const text = toKoreanConsentError(new Error('something exploded in GoTrue'));
    expect(text).not.toMatch(/[A-Za-z]/);
    expect(toKoreanConsentError(undefined)).not.toMatch(/[A-Za-z]/);
  });
});
