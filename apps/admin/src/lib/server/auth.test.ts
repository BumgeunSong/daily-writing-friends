import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VerifiedUser, Verifier } from './verify-token';

const ADMIN = 'admin@example.com';

async function loadAuth(adminEmails: string | undefined) {
  vi.resetModules();
  vi.stubEnv('ADMIN_EMAILS', adminEmails ?? '');
  return import('./auth');
}

function requestWithToken(token = 'any-token'): Request {
  return new Request('http://localhost/api/admin/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

function verifierFor(user: Partial<VerifiedUser>): Verifier {
  return async () => ({ id: 'user-1', email: ADMIN, emailVerified: true, ...user });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('ADMIN_EMAILS fail closed', () => {
  it.each([undefined, '', ' , ,'])('모듈 로드 시 throw한다: %j', async (value) => {
    await expect(loadAuth(value)).rejects.toThrow(/ADMIN_EMAILS/);
  });
});

describe('verifyAdmin', () => {
  it('허용 목록의 검증된 이메일은 통과한다', async () => {
    const { verifyAdmin } = await loadAuth(ADMIN);
    const result = await verifyAdmin(requestWithToken(), verifierFor({}));
    expect(result.email).toBe(ADMIN);
  });

  it('대소문자와 공백이 달라도 같은 이메일로 본다', async () => {
    const { verifyAdmin } = await loadAuth(' Admin@Example.com ');
    await expect(
      verifyAdmin(requestWithToken(), verifierFor({ email: ' ADMIN@example.COM ' })),
    ).resolves.toBeDefined();
  });

  it('허용 목록 밖 이메일은 forbidden이다', async () => {
    const { verifyAdmin } = await loadAuth(ADMIN);
    await expect(
      verifyAdmin(requestWithToken(), verifierFor({ email: 'member@example.com' })),
    ).rejects.toMatchObject({ code: 'forbidden', status: 403 });
  });

  it('허용 목록 이메일이어도 email 미검증이면 forbidden이다', async () => {
    const { verifyAdmin } = await loadAuth(ADMIN);
    await expect(
      verifyAdmin(requestWithToken(), verifierFor({ emailVerified: false })),
    ).rejects.toMatchObject({ code: 'forbidden', status: 403 });
  });

  it('이메일이 없는 토큰은 unauthorized다', async () => {
    const { verifyAdmin } = await loadAuth(ADMIN);
    await expect(
      verifyAdmin(requestWithToken(), verifierFor({ email: undefined })),
    ).rejects.toMatchObject({ code: 'unauthorized', status: 401 });
  });

  it('검증기가 거절한 토큰은 unauthorized다', async () => {
    const { verifyAdmin } = await loadAuth(ADMIN);
    const rejecting: Verifier = async () => {
      throw new Error('invalid JWT');
    };
    await expect(verifyAdmin(requestWithToken(), rejecting)).rejects.toMatchObject({
      code: 'unauthorized',
    });
  });

  it('Authorization 헤더가 없으면 unauthorized다', async () => {
    const { verifyAdmin } = await loadAuth(ADMIN);
    await expect(
      verifyAdmin(new Request('http://localhost/api/admin/me'), verifierFor({})),
    ).rejects.toMatchObject({ code: 'unauthorized' });
  });
});

describe('authenticateOptional', () => {
  it('허용 목록의 검증된 이메일만 isAdmin이다', async () => {
    const { authenticateOptional } = await loadAuth(ADMIN);
    const admin = await authenticateOptional(requestWithToken(), verifierFor({}));
    const member = await authenticateOptional(
      requestWithToken(),
      verifierFor({ email: 'member@example.com' }),
    );
    const unverified = await authenticateOptional(
      requestWithToken(),
      verifierFor({ emailVerified: false }),
    );
    expect([admin.isAdmin, member.isAdmin, unverified.isAdmin]).toEqual([true, false, false]);
  });
});
