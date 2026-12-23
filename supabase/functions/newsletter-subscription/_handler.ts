// 로그인 없는 공개 엔드포인트의 요청 처리. DB와 시계와 비밀은 밖에서 주입한다.
//
//   GET  ?token=...                                   상태만 읽는다. 아무것도 바꾸지 않는다.
//   POST ?token=...  본문 List-Unsubscribe=One-Click  메일 앱 원클릭 수신 거부(RFC 8058)
//   POST JSON {token, action}                         페이지 버튼. action: consent | unsubscribe | resubscribe
import { type TokenPurpose, verifyToken } from './_token.ts';

export type SubscriptionStatus = 'none' | 'subscribed' | 'unsubscribed' | 'blocked';
export type ApplyResult = 'subscribed' | 'unsubscribed' | 'blocked' | 'no_email';

export interface HandlerDeps {
  secret: string;
  nowSeconds: () => number;
  readStatus: (userId: string) => Promise<SubscriptionStatus>;
  apply: (userId: string, action: 'subscribe' | 'unsubscribe', source: 'mail_link' | 'mail_app') => Promise<ApplyResult>;
}

const MAX_BODY_BYTES = 4096;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Max-Age': '86400',
} as const;

export function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS_HEADERS },
  });
}

const PAGE_ACTIONS = {
  consent: { purpose: 'consent', apply: 'subscribe' },
  unsubscribe: { purpose: 'unsubscribe', apply: 'unsubscribe' },
  resubscribe: { purpose: 'unsubscribe', apply: 'subscribe' },
} as const satisfies Record<string, { purpose: TokenPurpose; apply: 'subscribe' | 'unsubscribe' }>;

type PageAction = keyof typeof PAGE_ACTIONS;

function isPageAction(value: unknown): value is PageAction {
  return typeof value === 'string' && Object.hasOwn(PAGE_ACTIONS, value);
}

async function readLimitedText(req: Request): Promise<string | null> {
  const text = await req.text();
  return new TextEncoder().encode(text).length > MAX_BODY_BYTES ? null : text;
}

async function checkToken(token: string | null | undefined, deps: HandlerDeps, purpose?: TokenPurpose) {
  if (!token) return { ok: false as const, response: json(400, { error: 'missing_token' }) };
  const result = await verifyToken(token, deps.secret, deps.nowSeconds(), purpose);
  if (!result.ok) return { ok: false as const, response: json(400, { error: result.reason }) };
  return { ok: true as const, userId: result.userId, purpose: result.purpose };
}

function respondApplied(result: ApplyResult): Response {
  if (result === 'no_email') return json(422, { error: 'no_email' });
  return json(200, { status: result });
}

export async function handleRequest(req: Request, deps: HandlerDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

  const url = new URL(req.url);

  if (req.method === 'GET') {
    const checked = await checkToken(url.searchParams.get('token'), deps);
    if (!checked.ok) return checked.response;
    return json(200, { purpose: checked.purpose, status: await deps.readStatus(checked.userId) });
  }

  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const rawBody = await readLimitedText(req);
  if (rawBody === null) return json(413, { error: 'body_too_large' });

  const contentType = req.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return json(400, { error: 'bad_request' });
    }
    const { token, action } = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as Record<string, unknown>;
    if (!isPageAction(action)) return json(400, { error: 'bad_action' });
    const rule = PAGE_ACTIONS[action];
    const checked = await checkToken(typeof token === 'string' ? token : null, deps, rule.purpose);
    if (!checked.ok) return checked.response;
    return respondApplied(await deps.apply(checked.userId, rule.apply, 'mail_link'));
  }

  // 메일 앱의 "구독 취소". 토큰은 헤더에 적힌 URL의 쿼리에 있고, 본문은 List-Unsubscribe=One-Click 이다.
  if (new URLSearchParams(rawBody).get('List-Unsubscribe') !== 'One-Click') {
    return json(400, { error: 'bad_request' });
  }
  const checked = await checkToken(url.searchParams.get('token'), deps, 'unsubscribe');
  if (!checked.ok) return checked.response;
  return respondApplied(await deps.apply(checked.userId, 'unsubscribe', 'mail_app'));
}
