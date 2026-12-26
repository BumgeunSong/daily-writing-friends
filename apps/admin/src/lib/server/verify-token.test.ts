import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUser = vi.fn();
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { getUser } }),
}));

import { createVerifier } from './verify-token';

const verify = createVerifier({ url: 'http://localhost:54321', anonKey: 'anon' });

beforeEach(() => {
  getUser.mockReset();
});

describe('createVerifier', () => {
  it('email_confirmed_at이 있으면 emailVerified다', async () => {
    getUser.mockResolvedValue({
      data: { user: { id: 'u1', email: 'a@example.com', email_confirmed_at: '2026-01-01T00:00:00Z' } },
      error: null,
    });
    await expect(verify('t')).resolves.toEqual({
      id: 'u1',
      email: 'a@example.com',
      emailVerified: true,
    });
  });

  it('user_metadata.email_verified를 스스로 true로 써도 믿지 않는다', async () => {
    getUser.mockResolvedValue({
      data: {
        user: {
          id: 'u2',
          email: 'a@example.com',
          email_confirmed_at: null,
          user_metadata: { email_verified: true },
        },
      },
      error: null,
    });
    await expect(verify('t')).resolves.toMatchObject({ emailVerified: false });
  });

  it('getUser 오류는 throw한다', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: 'invalid JWT' } });
    await expect(verify('t')).rejects.toThrow('invalid JWT');
  });

  it('url이나 anonKey가 비면 만들 때 throw한다', () => {
    expect(() => createVerifier({ url: '', anonKey: 'x' })).toThrow();
  });
});
