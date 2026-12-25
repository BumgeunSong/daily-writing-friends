import { assertEquals } from 'jsr:@std/assert@1';
import { extractBlock, handleRequest, isLocalOnlyWebhookSecret, isLocalSupabaseUrl, type WebhookDeps } from '../_handler.ts';
import { signSvixPayload, TOLERANCE_SECONDS } from '../_svix.ts';

const SECRET = 'whsec_' + btoa('test-signing-key-0123456789');
const NOW = 1_800_000_000;

const bounced = (type = 'Permanent') =>
  JSON.stringify({ type: 'email.bounced', data: { to: ['A@Example.com'], bounce: { type, subType: 'General' } } });
const complained = JSON.stringify({ type: 'email.complained', data: { to: ['b@example.com'] } });

function setup(overrides: Partial<WebhookDeps> = {}) {
  const calls: Array<{ svixId: string; eventType: string; emails: string[]; reason: string }> = [];
  const deps: WebhookDeps = {
    secret: SECRET,
    nowSeconds: () => NOW,
    blockAddresses: (svixId, eventType, emails, reason) => {
      calls.push({ svixId, eventType, emails, reason });
      return Promise.resolve(1);
    },
    ...overrides,
  };
  return { deps, calls };
}

async function signedRequest(body: string, opts: { id?: string; timestamp?: number; secret?: string; signature?: string } = {}) {
  const id = opts.id ?? 'msg_1';
  const timestamp = String(opts.timestamp ?? NOW);
  const signature = opts.signature ?? (await signSvixPayload(opts.secret ?? SECRET, id, timestamp, body));
  return new Request('https://example.test/functions/v1/newsletter-webhook', {
    method: 'POST',
    headers: { 'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': signature },
    body,
  });
}

Deno.test('영구 반송은 주소를 차단한다', async () => {
  const { deps, calls } = setup();
  const res = await handleRequest(await signedRequest(bounced()), deps);
  assertEquals(res.status, 200);
  assertEquals(calls, [{ svixId: 'msg_1', eventType: 'email.bounced', emails: ['A@Example.com'], reason: 'permanent bounce (General)' }]);
});

Deno.test('스팸 신고는 주소를 차단한다', async () => {
  const { deps, calls } = setup();
  assertEquals((await handleRequest(await signedRequest(complained), deps)).status, 200);
  assertEquals(calls[0].reason, 'spam complaint');
});

Deno.test('일시 반송과 다른 이벤트는 차단하지 않는다', async () => {
  const { deps, calls } = setup();
  assertEquals(await (await handleRequest(await signedRequest(bounced('Temporary')), deps)).json(), { handled: false });
  const delivered = JSON.stringify({ type: 'email.delivered', data: { to: ['a@example.com'] } });
  assertEquals(await (await handleRequest(await signedRequest(delivered), deps)).json(), { handled: false });
  assertEquals(calls.length, 0);
});

Deno.test('서명이 틀리면 401이고 DB 를 건드리지 않는다', async () => {
  const { deps, calls } = setup();
  const wrongSecret = 'whsec_' + btoa('another-key-abcdefghijklmnop');
  for (const req of [
    await signedRequest(bounced(), { secret: wrongSecret }),
    await signedRequest(bounced(), { signature: 'v1,AAAA' }),
    await signedRequest(bounced(), { signature: 'v2,whatever' }),
  ]) {
    assertEquals((await handleRequest(req, deps)).status, 401);
  }
  // 본문을 바꾸면 서명이 어긋난다.
  const tamperedBase = await signedRequest(bounced());
  const tampered = new Request(tamperedBase.url, { method: 'POST', headers: tamperedBase.headers, body: bounced().replace('A@', 'Z@') });
  assertEquals((await handleRequest(tampered, deps)).status, 401);
  assertEquals(calls.length, 0);
});

Deno.test('서명 헤더가 없으면 401', async () => {
  const { deps } = setup();
  const res = await handleRequest(new Request('https://example.test/x', { method: 'POST', body: bounced() }), deps);
  assertEquals(res.status, 401);
});

Deno.test('오래됐거나 미래의 타임스탬프는 거부한다(replay)', async () => {
  const { deps, calls } = setup();
  assertEquals((await handleRequest(await signedRequest(bounced(), { timestamp: NOW - TOLERANCE_SECONDS - 1 }), deps)).status, 401);
  assertEquals((await handleRequest(await signedRequest(bounced(), { timestamp: NOW + TOLERANCE_SECONDS + 1 }), deps)).status, 401);
  assertEquals(calls.length, 0);
});

Deno.test('같은 이벤트를 다시 받아도 200으로 중복 처리를 알린다', async () => {
  const { deps } = setup({ blockAddresses: () => Promise.resolve(-1) });
  const body = await (await handleRequest(await signedRequest(bounced()), deps)).json();
  assertEquals(body, { handled: true, duplicate: true, blocked: 0 });
});

Deno.test('POST 가 아니면 405', async () => {
  const { deps } = setup();
  assertEquals((await handleRequest(new Request('https://example.test/x'), deps)).status, 405);
});

Deno.test('extractBlock: 주소가 없으면 차단 대상이 아니다', () => {
  assertEquals(extractBlock({ type: 'email.complained', data: { to: [] } }), null);
  assertEquals(extractBlock('x'), null);
});

Deno.test('로컬 전용 서명 비밀은 로컬 주소에서만 허용한다', () => {
  const example = 'whsec_' + btoa('local-dev-only-do-not-use-in-prod');
  assertEquals(isLocalOnlyWebhookSecret(example), true);
  assertEquals(isLocalOnlyWebhookSecret(SECRET), false);
  assertEquals(isLocalSupabaseUrl('http://127.0.0.1:54321'), true);
  assertEquals(isLocalSupabaseUrl('http://kong:8000'), true);
  assertEquals(isLocalSupabaseUrl('https://abc.supabase.co'), false);
  assertEquals(isLocalSupabaseUrl('https://127.0.0.1.evil.test'), false);
});
