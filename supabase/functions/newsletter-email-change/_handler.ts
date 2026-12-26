// 로그인한 사용자의 이메일 변경 요청 처리. 인증, DB, 메일 발송은 밖에서 주입한다.
//
//   POST JSON {action: 'request', email}   새 주소로 확인 메일을 보낸다(대기 중인 변경을 만들거나 바꾼다)
//   POST JSON {action: 'resend'}           대기 중인 주소로 확인 메일을 다시 보낸다
//   POST JSON {action: 'cancel'}           대기 중인 변경을 지운다
// 주소는 확인 링크를 눌러야 바뀐다. 이 함수는 users.email 을 건드리지 않는다.

export const REJECTED_OUTCOMES = ['throttled', 'unchanged', 'invalid_email', 'no_pending'] as const;
export type RejectedOutcome = (typeof REJECTED_OUTCOMES)[number];

export type RequestResult =
  | { outcome: 'sent'; requestId: string; newEmail: string }
  | { outcome: RejectedOutcome };

export interface HandlerDeps {
  /** 로그인한 일반 사용자의 id. OAuth 클라이언트 토큰이나 로그인 없음이면 null. */
  authenticate: (req: Request) => Promise<string | null>;
  requestChange: (userId: string, email: string | null) => Promise<RequestResult>;
  cancelChange: (userId: string) => Promise<void>;
  sendConfirmation: (input: { to: string; userId: string; requestId: string }) => Promise<void>;
}

const MAX_BODY_BYTES = 2048;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Max-Age': '86400',
} as const;

export function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS_HEADERS },
  });
}

const REJECTED: Record<RejectedOutcome, { status: number; error: string }> = {
  throttled: { status: 429, error: 'throttled' },
  unchanged: { status: 422, error: 'unchanged' },
  invalid_email: { status: 422, error: 'invalid_email' },
  no_pending: { status: 409, error: 'no_pending' },
};

export async function handleRequest(req: Request, deps: HandlerDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const userId = await deps.authenticate(req);
  if (!userId) return json(401, { error: 'unauthorized' });

  const rawBody = await req.text();
  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) return json(413, { error: 'body_too_large' });
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return json(400, { error: 'bad_request' });
  }
  const body: Record<string, unknown> = typeof parsed === 'object' && parsed !== null ? { ...parsed } : {};
  const { action, email } = body;

  if (action === 'cancel') {
    await deps.cancelChange(userId);
    return json(200, { outcome: 'canceled' });
  }
  if (action !== 'request' && action !== 'resend') return json(400, { error: 'bad_action' });
  if (action === 'request' && typeof email !== 'string') return json(400, { error: 'bad_request' });

  const result = await deps.requestChange(userId, typeof email === 'string' && action === 'request' ? email : null);
  if (result.outcome !== 'sent') {
    const rejected = REJECTED[result.outcome];
    return json(rejected.status, { error: rejected.error });
  }

  await deps.sendConfirmation({ to: result.newEmail, userId, requestId: result.requestId });
  return json(200, { outcome: 'sent', email: result.newEmail });
}
