import { assertEquals, assertRejects, assertStringIncludes } from 'jsr:@std/assert@1';
import { buildEmailChangeMail } from '../../_shared/emailChangeMessage.ts';
import type { MessageConfig } from '../../_shared/newsletterMessage.ts';
import { verifyToken } from '../../newsletter-subscription/_token.ts';
import { handleRequest, type HandlerDeps, type RejectedOutcome, type RequestResult } from '../_handler.ts';

const USER = 'f0000000-0000-0000-0000-00000000000a';
const REQUEST_ID = 'a0000000-0000-0000-0000-0000000000a1';
const URL_BASE = 'https://example.test/functions/v1/newsletter-email-change';

function makeDeps(overrides: Partial<HandlerDeps> = {}, result?: RequestResult) {
  const requested: Array<[string, string | null]> = [];
  const sent: Array<{ to: string; userId: string; requestId: string }> = [];
  const canceled: string[] = [];
  const deps: HandlerDeps = {
    authenticate: () => Promise.resolve(USER),
    requestChange: (userId, email) => {
      requested.push([userId, email]);
      return Promise.resolve(result ?? { outcome: 'sent', requestId: REQUEST_ID, newEmail: email ?? 'pending@example.com' });
    },
    cancelChange: (userId) => {
      canceled.push(userId);
      return Promise.resolve();
    },
    sendConfirmation: (input) => {
      sent.push(input);
      return Promise.resolve('sent');
    },
    ...overrides,
  };
  return { deps, requested, sent, canceled };
}

const post = (body: unknown) =>
  new Request(URL_BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

Deno.test('request sends one confirmation to the new address', async () => {
  const { deps, requested, sent } = makeDeps();
  const res = await handleRequest(post({ action: 'request', email: 'new@example.com' }), deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { outcome: 'sent', email: 'new@example.com' });
  assertEquals(requested, [[USER, 'new@example.com']]);
  assertEquals(sent, [{ to: 'new@example.com', userId: USER, requestId: REQUEST_ID }]);
});

Deno.test('mail delivery failure is a 502, and a failed new request leaves no pending change', async () => {
  const { deps, canceled } = makeDeps({ sendConfirmation: () => Promise.resolve('failed') });
  const res = await handleRequest(post({ action: 'request', email: 'new@example.com' }), deps);
  assertEquals(res.status, 502);
  assertEquals(await res.json(), { error: 'mail_failed' });
  assertEquals(canceled, [USER]);
});

Deno.test('a thrown defect while sending also clears the new pending change and still surfaces', async () => {
  const { deps, canceled } = makeDeps({ sendConfirmation: () => Promise.reject(new TypeError('misconfigured')) });
  await assertRejects(() => handleRequest(post({ action: 'request', email: 'new@example.com' }), deps), TypeError);
  assertEquals(canceled, [USER]);
});

Deno.test('a failed resend keeps the pending change', async () => {
  const { deps, canceled } = makeDeps({ sendConfirmation: () => Promise.resolve('failed') });
  assertEquals((await handleRequest(post({ action: 'resend' }), deps)).status, 502);
  assertEquals(canceled, []);
});

Deno.test('resend reuses the pending address', async () => {
  const { deps, requested, sent } = makeDeps();
  assertEquals((await handleRequest(post({ action: 'resend' }), deps)).status, 200);
  assertEquals(requested, [[USER, null]]);
  assertEquals(sent[0].to, 'pending@example.com');
});

Deno.test('rejected outcomes send nothing', async () => {
  const cases: Array<[RejectedOutcome, number]> = [
    ['throttled', 429],
    ['unchanged', 422],
    ['invalid_email', 422],
    ['no_pending', 409],
  ];
  for (const [outcome, status] of cases) {
    const { deps, sent } = makeDeps({}, { outcome });
    const res = await handleRequest(post({ action: 'request', email: 'x@example.com' }), deps);
    assertEquals(res.status, status, outcome);
    assertEquals(sent.length, 0, outcome);
  }
});

Deno.test('cancel clears the pending change without mailing', async () => {
  const { deps, canceled, sent } = makeDeps();
  const res = await handleRequest(post({ action: 'cancel' }), deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { outcome: 'canceled' });
  assertEquals(canceled, [USER]);
  assertEquals(sent.length, 0);
});

Deno.test('unauthenticated, bad action, bad body and wrong method are rejected before any write', async () => {
  const anon = makeDeps({ authenticate: () => Promise.resolve(null) });
  assertEquals((await handleRequest(post({ action: 'request', email: 'a@b.co' }), anon.deps)).status, 401);
  assertEquals(anon.requested.length + anon.canceled.length + anon.sent.length, 0);

  const { deps, requested } = makeDeps();
  assertEquals((await handleRequest(post({ action: 'nuke' }), deps)).status, 400);
  assertEquals((await handleRequest(post({ action: 'request' }), deps)).status, 400);
  assertEquals((await handleRequest(post({ action: 'request', email: 42 }), deps)).status, 400);
  const bad = new Request(URL_BASE, { method: 'POST', body: '{' });
  assertEquals((await handleRequest(bad, deps)).status, 400);
  const big = new Request(URL_BASE, { method: 'POST', body: 'x'.repeat(3000) });
  assertEquals((await handleRequest(big, deps)).status, 413);
  assertEquals((await handleRequest(new Request(URL_BASE, { method: 'GET' }), deps)).status, 405);
  assertEquals((await handleRequest(new Request(URL_BASE, { method: 'OPTIONS' }), deps)).status, 204);
  assertEquals(requested.length, 0);
});

Deno.test('confirmation mail is transactional: link only, no unsubscribe link or header', async () => {
  const config: MessageConfig = {
    from: '매글프 <news@dailywritingfriends.com>',
    appUrl: 'https://app.test',
    functionsBaseUrl: 'https://fn.test',
    tokenSecret: 'secret',
  };
  const now = 1_800_000_000;
  const mail = await buildEmailChangeMail({ to: 'n@example.com', userId: USER, requestId: REQUEST_ID }, config, now);

  assertEquals(mail.headers, {});
  for (const marker of ['unsubscribe', '수신 거부', '구독 취소']) {
    assertEquals(mail.html.includes(marker), false, marker);
    assertEquals(mail.text.includes(marker), false, marker);
  }
  const escaped = await buildEmailChangeMail({ to: 'a&b"c<d>@example.com', userId: USER, requestId: REQUEST_ID }, config, now);
  assertStringIncludes(escaped.html, 'a&amp;b&quot;c&lt;d&gt;@example.com');

  const token = new URL(mail.text.split('\n').find((line) => line.startsWith('https://')) as string).searchParams.get('token');
  assertEquals(await verifyToken(token as string, 'secret', now, 'email_change'), {
    ok: true,
    userId: USER,
    purpose: 'email_change',
    requestId: REQUEST_ID,
  });
  assertStringIncludes(mail.html, `https://app.test/newsletter/email?token=${token}`);
});
