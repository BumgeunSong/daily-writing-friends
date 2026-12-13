import { afterEach, describe, expect, it } from 'vitest';
import { getSupabaseAuthIssuer } from './supabase';

afterEach(() => {
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_ANON_KEY;
});

describe('getSupabaseAuthIssuer', () => {
  const expected = 'https://abc.supabase.co/auth/v1';

  it.each([
    ['정상 URL', 'https://abc.supabase.co'],
    ['슬래시로 끝나는 URL', 'https://abc.supabase.co/'],
    ['끝에 개행이 붙은 URL', 'https://abc.supabase.co\n'],
    ['슬래시와 개행이 함께 붙은 URL', ' https://abc.supabase.co/\r\n'],
  ])('%s', (_name, url) => {
    process.env.SUPABASE_URL = url;
    process.env.SUPABASE_ANON_KEY = 'anon';
    expect(getSupabaseAuthIssuer()).toBe(expected);
  });

  it('URL이 공백뿐이면 미설정으로 보고 던진다', () => {
    process.env.SUPABASE_URL = '\n';
    process.env.SUPABASE_ANON_KEY = 'anon';
    expect(() => getSupabaseAuthIssuer()).toThrow('must be set');
  });
});
