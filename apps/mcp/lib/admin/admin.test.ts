import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { afterEach, describe, expect, it } from 'vitest';
import { AdminOnlyError, hasAdminAllowlist, isAdminAuth, parseAdminEmails, requireAdmin } from './admin';

const auth = (email: unknown): AuthInfo => ({ token: 't', clientId: 'c', scopes: [], extra: { userId: 'u', email } });

afterEach(() => {
  delete process.env.ADMIN_EMAILS;
});

describe('parseAdminEmails', () => {
  it('쉼표로 나누고 공백과 대소문자를 정리한다', () => {
    expect([...parseAdminEmails(' A@x.com, b@x.com ,,')]).toEqual(['a@x.com', 'b@x.com']);
  });

  it('개행과 공백이 섞인 목록도 정확히 파싱한다', () => {
    expect([...parseAdminEmails('a@x.com,\n b@x.com \r\n,\tC@x.com\n')]).toEqual(['a@x.com', 'b@x.com', 'c@x.com']);
  });
});

describe('admin 판별', () => {
  it('목록에 있는 검증된 이메일만 admin이다', () => {
    process.env.ADMIN_EMAILS = 'Admin@x.com';
    expect(isAdminAuth(auth('admin@x.com'))).toBe(true);
    expect(isAdminAuth(auth('other@x.com'))).toBe(false);
    expect(isAdminAuth(auth(undefined))).toBe(false);
    expect(isAdminAuth(undefined)).toBe(false);
  });

  it('환경변수 값 끝에 개행이 붙어도 admin으로 판별한다', () => {
    process.env.ADMIN_EMAILS = 'admin@x.com\n';
    expect(isAdminAuth(auth('admin@x.com'))).toBe(true);
  });

  it('목록이 비어 있거나 없으면 아무도 admin이 아니다', () => {
    expect(hasAdminAllowlist()).toBe(false);
    expect(isAdminAuth(auth('admin@x.com'))).toBe(false);
    process.env.ADMIN_EMAILS = ' , ';
    expect(hasAdminAllowlist()).toBe(false);
    expect(isAdminAuth(auth(''))).toBe(false);
  });

  it('requireAdmin은 admin이 아니면 던진다', () => {
    process.env.ADMIN_EMAILS = 'admin@x.com';
    expect(() => requireAdmin(auth('other@x.com'))).toThrow(AdminOnlyError);
    expect(requireAdmin(auth('admin@x.com')).email).toBe('admin@x.com');
  });
});
