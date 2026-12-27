import { assert, assertEquals } from 'jsr:@std/assert@1';
import senderDomains from './sender-domains.json' with { type: 'json' };
import { DEFAULT_NEWSLETTER_FROM, messageConfigFromEnv, senderDomain } from './newsletterMessage.ts';

const ALLOWED: readonly string[] = senderDomains.domains;

const baseEnv: Record<string, string> = { NEWSLETTER_TOKEN_SECRET: 's', SUPABASE_URL: 'https://example.test' };

Deno.test('발신 주소를 환경변수로 덮지 않으면 기본 from 도메인은 검증된 도메인이다', () => {
  const config = messageConfigFromEnv((name) => baseEnv[name]);
  assert(ALLOWED.includes(senderDomain(config.from)), `검증되지 않은 발신 도메인: ${senderDomain(config.from)}`);
});

Deno.test('기본 from 상수의 도메인도 검증된 도메인이다', () => {
  assert(ALLOWED.includes(senderDomain(DEFAULT_NEWSLETTER_FROM)));
});

Deno.test('허용 목록은 비어 있지 않고 루트 도메인을 담지 않는다', () => {
  assert(ALLOWED.length > 0);
  assertEquals(ALLOWED.filter((d) => d === 'dailywritingfriends.com'), []);
});

Deno.test('이름이 붙은 형식과 주소만 있는 형식에서 도메인을 읽는다', () => {
  assertEquals(senderDomain('매글프 <news@mail.dailywritingfriends.com>'), 'mail.dailywritingfriends.com');
  assertEquals(senderDomain('news@mail.dailywritingfriends.com'), 'mail.dailywritingfriends.com');
});
