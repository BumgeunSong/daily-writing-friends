import { afterEach, describe, expect, it } from 'vitest';
import { GET } from './route';

afterEach(() => {
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_ANON_KEY;
});

describe('GET /.well-known/oauth-protected-resource', () => {
  it('SUPABASE_URL 끝에 개행이 있어도 authorization_servers가 정상 URL이다', async () => {
    process.env.SUPABASE_URL = 'https://abc.supabase.co\n';
    process.env.SUPABASE_ANON_KEY = 'anon\n';

    const res = await GET(new Request('https://mcp.example.com/.well-known/oauth-protected-resource'));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.authorization_servers).toEqual(['https://abc.supabase.co/auth/v1']);
  });
});
