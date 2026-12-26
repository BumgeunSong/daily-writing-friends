import { assertEquals } from 'jsr:@std/assert@1';
import { type ApplyResult, handleRequest, type HandlerDeps, type SubscriptionStatus } from '../_handler.ts';
import {
  CONSENT_TOKEN_TTL_SECONDS,
  EMAIL_CHANGE_TOKEN_TTL_SECONDS,
  signConsentToken,
  signEmailChangeToken,
  signToken, signUnsubscribeToken,
  verifyToken,
} from '../_token.ts';

const SECRET = 'test-secret';
const USER = 'f0000000-0000-0000-0000-00000000000a';
const NOW = 1_800_000_000;

function makeDeps(overrides: Partial<HandlerDeps> = {}) {
  const calls: Array<[string, string, string]> = [];
  const deps: HandlerDeps = {
    secret: SECRET,
    nowSeconds: () => NOW,
    readStatus: (): Promise<SubscriptionStatus> => Promise.resolve('none'),
    readEmailChange: () => Promise.resolve(null),
    confirmEmailChange: () => Promise.resolve('stale'),
    apply: (userId, action, source): Promise<ApplyResult> => {
      calls.push([userId, action, source]);
      return Promise.resolve(action === 'subscribe' ? 'subscribed' : 'unsubscribed');
    },
    ...overrides,
  };
  return { deps, calls };
}

const URL_BASE = 'https://example.test/functions/v1/newsletter-subscription';
const pageRequest = (token: unknown, action: unknown) =>
  new Request(URL_BASE, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, action }),
  });
const oneClick = (token: string, body = 'List-Unsubscribe=One-Click') =>
  new Request(`${URL_BASE}?token=${token}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });

Deno.test('token: round trip, tamper, wrong secret, malformed', async () => {
  const token = await signUnsubscribeToken(USER, SECRET);
  assertEquals(await verifyToken(token, SECRET, NOW), { ok: true, userId: USER, purpose: 'unsubscribe' });

  const [body, sig] = token.split('.');
  const forgedBody = btoa(JSON.stringify({ u: 'someone-else', p: 'unsubscribe' })).replace(/=+$/, '');
  assertEquals((await verifyToken(`${forgedBody}.${sig}`, SECRET, NOW)).ok, false);
  assertEquals((await verifyToken(`${body}.${sig.slice(0, -2)}AA`, SECRET, NOW)).ok, false);
  assertEquals((await verifyToken(token, 'other-secret', NOW)).ok, false);
  for (const bad of ['', 'abc', 'a.b.c', '.', 'a.', '.b', '!!!.???']) {
    assertEquals((await verifyToken(bad, SECRET, NOW)).ok, false, bad);
  }
});

Deno.test('token: consent expires, unsubscribe never does', async () => {
  const consent = await signConsentToken(USER, SECRET, NOW);
  assertEquals((await verifyToken(consent, SECRET, NOW + CONSENT_TOKEN_TTL_SECONDS - 1)).ok, true);
  assertEquals(await verifyToken(consent, SECRET, NOW + CONSENT_TOKEN_TTL_SECONDS), { ok: false, reason: 'expired' });

  const unsubscribe = await signUnsubscribeToken(USER, SECRET);
  assertEquals((await verifyToken(unsubscribe, SECRET, NOW + 100 * CONSENT_TOKEN_TTL_SECONDS)).ok, true);
});

Deno.test('token: consent without expiry is rejected even when signed', async () => {
  const token = await signToken({ userId: USER, purpose: 'consent' }, SECRET);
  assertEquals(await verifyToken(token, SECRET, NOW), { ok: false, reason: 'malformed' });
});

Deno.test('token: purpose mismatch is rejected', async () => {
  const consent = await signConsentToken(USER, SECRET, NOW);
  assertEquals(await verifyToken(consent, SECRET, NOW, 'unsubscribe'), { ok: false, reason: 'wrong_purpose' });
});

Deno.test('GET reads status and never writes', async () => {
  const { deps, calls } = makeDeps({ readStatus: () => Promise.resolve('subscribed') });
  const token = await signConsentToken(USER, SECRET, NOW);
  const res = await handleRequest(new Request(`${URL_BASE}?token=${token}`), deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { purpose: 'consent', status: 'subscribed' });
  assertEquals(calls.length, 0);
});

Deno.test('GET rejects missing, forged and expired tokens', async () => {
  const { deps, calls } = makeDeps();
  assertEquals((await handleRequest(new Request(URL_BASE), deps)).status, 400);
  assertEquals((await handleRequest(new Request(`${URL_BASE}?token=forged.token`), deps)).status, 400);
  const expired = await signConsentToken(USER, SECRET, NOW - CONSENT_TOKEN_TTL_SECONDS - 10);
  const res = await handleRequest(new Request(`${URL_BASE}?token=${expired}`), deps);
  assertEquals(res.status, 400);
  assertEquals((await res.json()).error, 'expired');
  assertEquals(calls.length, 0);
});

Deno.test('POST page: consent, unsubscribe and resubscribe route to the right transition', async () => {
  const { deps, calls } = makeDeps();
  const consent = await signConsentToken(USER, SECRET, NOW);
  const unsubscribe = await signUnsubscribeToken(USER, SECRET);

  assertEquals(await (await handleRequest(pageRequest(consent, 'consent'), deps)).json(), { status: 'subscribed' });
  assertEquals(await (await handleRequest(pageRequest(unsubscribe, 'unsubscribe'), deps)).json(), { status: 'unsubscribed' });
  assertEquals(await (await handleRequest(pageRequest(unsubscribe, 'resubscribe'), deps)).json(), { status: 'subscribed' });
  assertEquals(calls, [
    [USER, 'subscribe', 'mail_link'],
    [USER, 'unsubscribe', 'mail_link'],
    [USER, 'subscribe', 'mail_link'],
  ]);
});

Deno.test('POST page: cross-purpose token reuse is rejected', async () => {
  const { deps, calls } = makeDeps();
  const consent = await signConsentToken(USER, SECRET, NOW);
  const unsubscribe = await signUnsubscribeToken(USER, SECRET);
  assertEquals((await handleRequest(pageRequest(consent, 'unsubscribe'), deps)).status, 400);
  assertEquals((await handleRequest(pageRequest(consent, 'resubscribe'), deps)).status, 400);
  assertEquals((await handleRequest(pageRequest(unsubscribe, 'consent'), deps)).status, 400);
  assertEquals(calls.length, 0);
});

Deno.test('POST without token, with bad action or bad body is rejected', async () => {
  const { deps, calls } = makeDeps();
  const token = await signUnsubscribeToken(USER, SECRET);
  assertEquals((await handleRequest(pageRequest(undefined, 'unsubscribe'), deps)).status, 400);
  assertEquals((await handleRequest(pageRequest(token, 'delete'), deps)).status, 400);
  assertEquals((await handleRequest(pageRequest(token, '__proto__'), deps)).status, 400);
  assertEquals((await handleRequest(pageRequest(token, undefined), deps)).status, 400);
  assertEquals(
    (await handleRequest(new Request(URL_BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' }), deps)).status,
    400,
  );
  assertEquals((await handleRequest(new Request(URL_BASE, { method: 'POST', body: '' }), deps)).status, 400);
  assertEquals(calls.length, 0);
});

Deno.test('one-click POST unsubscribes immediately as mail_app', async () => {
  const { deps, calls } = makeDeps();
  const token = await signUnsubscribeToken(USER, SECRET);
  const res = await handleRequest(oneClick(token), deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { status: 'unsubscribed' });
  assertEquals(calls, [[USER, 'unsubscribe', 'mail_app']]);
});

Deno.test('one-click POST requires the one-click body, a valid token and the unsubscribe purpose', async () => {
  const { deps, calls } = makeDeps();
  const token = await signUnsubscribeToken(USER, SECRET);
  const consent = await signConsentToken(USER, SECRET, NOW);
  assertEquals((await handleRequest(oneClick(token, ''), deps)).status, 400);
  assertEquals((await handleRequest(oneClick(token, 'List-Unsubscribe=Other'), deps)).status, 400);
  assertEquals((await handleRequest(oneClick('forged.token'), deps)).status, 400);
  assertEquals((await handleRequest(oneClick(consent), deps)).status, 400);
  assertEquals((await handleRequest(new Request(URL_BASE, { method: 'POST', body: 'List-Unsubscribe=One-Click' }), deps)).status, 400);
  assertEquals(calls.length, 0);
});

Deno.test('blocked and no-email results are reported, never revived', async () => {
  const token = await signConsentToken(USER, SECRET, NOW);
  const blocked = makeDeps({ apply: () => Promise.resolve('blocked') });
  const res = await handleRequest(pageRequest(token, 'consent'), blocked.deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { status: 'blocked' });

  const noEmail = makeDeps({ apply: () => Promise.resolve('no_email') });
  assertEquals((await handleRequest(pageRequest(token, 'consent'), noEmail.deps)).status, 422);
});

Deno.test('oversized body and unsupported methods', async () => {
  const { deps } = makeDeps();
  const big = new Request(URL_BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'x'.repeat(5000) });
  assertEquals((await handleRequest(big, deps)).status, 413);
  assertEquals((await handleRequest(new Request(URL_BASE, { method: 'DELETE' }), deps)).status, 405);
  assertEquals((await handleRequest(new Request(URL_BASE, { method: 'OPTIONS' }), deps)).status, 204);
});

Deno.test('signed token whose user id is not a uuid is a 400, not a DB error', async () => {
  const { deps, calls } = makeDeps();
  const token = await signToken({ userId: 'not-a-uuid', purpose: 'unsubscribe' }, SECRET);
  assertEquals(await verifyToken(token, SECRET, NOW), { ok: false, reason: 'malformed' });
  assertEquals((await handleRequest(oneClick(token), deps)).status, 400);
  assertEquals((await handleRequest(new Request(`${URL_BASE}?token=${token}`), deps)).status, 400);
  assertEquals(calls.length, 0);
});

const REQUEST_ID = 'a0000000-0000-0000-0000-0000000000a1';

Deno.test('email change token: carries the request id and expires', async () => {
  const token = await signEmailChangeToken(USER, REQUEST_ID, SECRET, NOW);
  assertEquals(await verifyToken(token, SECRET, NOW), {
    ok: true,
    userId: USER,
    purpose: 'email_change',
    requestId: REQUEST_ID,
  });
  assertEquals(await verifyToken(token, SECRET, NOW + EMAIL_CHANGE_TOKEN_TTL_SECONDS), { ok: false, reason: 'expired' });
  assertEquals(await verifyToken(token, SECRET, NOW, 'consent'), { ok: false, reason: 'wrong_purpose' });

  const withoutRequest = await signToken({ userId: USER, purpose: 'email_change', expiresAtSeconds: NOW + 60 }, SECRET);
  assertEquals(await verifyToken(withoutRequest, SECRET, NOW), { ok: false, reason: 'malformed' });
  const withoutExpiry = await signToken({ userId: USER, purpose: 'email_change', requestId: REQUEST_ID }, SECRET);
  assertEquals(await verifyToken(withoutExpiry, SECRET, NOW), { ok: false, reason: 'malformed' });
});

Deno.test('email change: GET reads only, POST confirms once the request id matches', async () => {
  const token = await signEmailChangeToken(USER, REQUEST_ID, SECRET, NOW);
  const confirmed: Array<[string, string]> = [];
  const { deps } = makeDeps({
    readStatus: () => Promise.resolve('unsubscribed'),
    readEmailChange: () => Promise.resolve({ requestId: REQUEST_ID, newEmail: 'new@example.com' }),
    confirmEmailChange: (userId, requestId) => {
      confirmed.push([userId, requestId]);
      return Promise.resolve('confirmed');
    },
  });

  const peek = await handleRequest(new Request(`${URL_BASE}?token=${token}`), deps);
  assertEquals(peek.status, 200);
  assertEquals(await peek.json(), { purpose: 'email_change', status: 'unsubscribed', email: 'new@example.com' });
  assertEquals(confirmed.length, 0);

  const done = await handleRequest(pageRequest(token, 'confirm_email'), deps);
  assertEquals(done.status, 200);
  assertEquals(await done.json(), { status: 'subscribed' });
  assertEquals(confirmed, [[USER, REQUEST_ID]]);
});

Deno.test('email change: a link for a replaced or canceled request is dead', async () => {
  const token = await signEmailChangeToken(USER, REQUEST_ID, SECRET, NOW);
  const replaced = makeDeps({
    readEmailChange: () => Promise.resolve({ requestId: 'b0000000-0000-0000-0000-0000000000b2', newEmail: 'other@example.com' }),
  });
  assertEquals((await handleRequest(new Request(`${URL_BASE}?token=${token}`), replaced.deps)).status, 410);

  const canceled = makeDeps({ readEmailChange: () => Promise.resolve(null) });
  assertEquals((await handleRequest(new Request(`${URL_BASE}?token=${token}`), canceled.deps)).status, 410);

  const raced = makeDeps({ confirmEmailChange: () => Promise.resolve('stale') });
  assertEquals((await handleRequest(pageRequest(token, 'confirm_email'), raced.deps)).status, 410);
});

Deno.test('email change: other tokens cannot confirm an address', async () => {
  const { deps } = makeDeps();
  const consent = await signConsentToken(USER, SECRET, NOW);
  assertEquals((await handleRequest(pageRequest(consent, 'confirm_email'), deps)).status, 400);
  const unsubscribe = await signUnsubscribeToken(USER, SECRET);
  assertEquals((await handleRequest(pageRequest(unsubscribe, 'confirm_email'), deps)).status, 400);
});

Deno.test('email change token cannot change the subscription through other actions', async () => {
  const { deps, calls } = makeDeps();
  const token = await signEmailChangeToken(USER, REQUEST_ID, SECRET, NOW);
  for (const action of ['consent', 'unsubscribe', 'resubscribe']) {
    assertEquals((await handleRequest(pageRequest(token, action), deps)).status, 400, action);
  }
  assertEquals((await handleRequest(oneClick(token), deps)).status, 400);
  assertEquals(calls.length, 0);
});
