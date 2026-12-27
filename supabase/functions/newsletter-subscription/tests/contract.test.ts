// 응답 계약. 같은 픽스처(contracts/newsletter-subscription.json)를 웹 테스트가 읽어 웹이 이 응답을 제대로 해석하는지 본다.
// 응답 모양을 바꾸면 이 테스트가 깨지고, 픽스처를 고치면 웹 테스트가 깨진다.
import { assertEquals } from 'jsr:@std/assert@1';
import { type ApplyResult, handleRequest, type HandlerDeps, type SubscriptionStatus } from '../_handler.ts';
import { signConsentToken, signEmailChangeToken, signUnsubscribeToken } from '../_token.ts';

const SECRET = 'contract-secret';
const USER = 'f0000000-0000-0000-0000-00000000000a';
const REQUEST_ID = 'a0000000-0000-0000-0000-00000000000b';
const OTHER_REQUEST_ID = 'a0000000-0000-0000-0000-00000000000c';
const NOW = 1_800_000_000;
const ENDPOINT = 'https://example.test/functions/v1/newsletter-subscription';

type TokenKind = 'consent' | 'unsubscribe' | 'email_change' | 'none' | 'forged';

interface ContractCase {
  name: string;
  request: { method: 'GET' | 'POST' | 'DELETE'; token: TokenKind; action?: string; oneClick?: true };
  state: {
    status: SubscriptionStatus;
    pending?: { newEmail: string; sameRequest: boolean };
    apply?: ApplyResult;
    confirm?: 'confirmed' | 'stale';
  };
  response: { status: number; body: unknown };
}

const fixture = JSON.parse(
  await Deno.readTextFile(new URL('../../../../contracts/newsletter-subscription.json', import.meta.url)),
) as { cases: ContractCase[] };

function depsFor(state: ContractCase['state']): HandlerDeps {
  return {
    secret: SECRET,
    nowSeconds: () => NOW,
    readStatus: () => Promise.resolve(state.status),
    readEmailChange: () =>
      Promise.resolve(
        state.pending
          ? { requestId: state.pending.sameRequest ? REQUEST_ID : OTHER_REQUEST_ID, newEmail: state.pending.newEmail }
          : null,
      ),
    confirmEmailChange: () => Promise.resolve(state.confirm ?? 'stale'),
    apply: () => Promise.resolve(state.apply ?? 'subscribed'),
  };
}

async function tokenFor(kind: TokenKind): Promise<string | null> {
  switch (kind) {
    case 'consent':
      return signConsentToken(USER, SECRET, NOW);
    case 'unsubscribe':
      return signUnsubscribeToken(USER, SECRET);
    case 'email_change':
      return signEmailChangeToken(USER, REQUEST_ID, SECRET, NOW);
    case 'forged':
      return 'forged.token';
    case 'none':
      return null;
  }
}

async function requestFor(spec: ContractCase['request']): Promise<Request> {
  const token = await tokenFor(spec.token);
  if (spec.method === 'GET') return new Request(token ? `${ENDPOINT}?token=${token}` : ENDPOINT);
  if (spec.method === 'DELETE') return new Request(ENDPOINT, { method: 'DELETE' });
  if (spec.oneClick) {
    return new Request(`${ENDPOINT}?token=${token}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    });
  }
  return new Request(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, action: spec.action }),
  });
}

for (const { name, request, state, response } of fixture.cases) {
  Deno.test(`계약: ${name}`, async () => {
    const res = await handleRequest(await requestFor(request), depsFor(state));
    assertEquals({ status: res.status, body: await res.json() }, response);
  });
}
