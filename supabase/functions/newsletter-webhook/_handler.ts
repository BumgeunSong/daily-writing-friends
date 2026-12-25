// Resend 웹훅 요청 처리. 반송(영구)과 스팸 신고가 오면 해당 주소를 차단 상태로 바꾼다.
// DB, 시계, 비밀은 밖에서 주입한다.
//
// 구독해야 할 Resend 이벤트: email.bounced, email.complained. 다른 이벤트는 받아도 아무것도 하지 않는다.
// 일시 반송(Temporary 등)은 차단하지 않는다. 메일함이 가득 찬 경우처럼 주소가 살아 있을 수 있다.
import { verifySvixSignature } from './_svix.ts';

export interface WebhookDeps {
  secret: string;
  nowSeconds: () => number;
  /** 차단한 회원 수를 돌려준다. 이미 처리한 svix-id 면 -1. */
  blockAddresses: (svixId: string, eventType: string, emails: string[], reason: string) => Promise<number>;
}

const MAX_BODY_BYTES = 100_000;

/** .env.example 에 적힌 로컬 전용 공개 서명 비밀(디코드하면 local-dev-only-do-not-use-in-prod). */
const LOCAL_ONLY_WEBHOOK_SECRET = 'whsec_bG9jYWwtZGV2LW9ubHktZG8tbm90LXVzZS1pbi1wcm9k';

export const isLocalOnlyWebhookSecret = (secret: string) => secret === LOCAL_ONLY_WEBHOOK_SECRET;
export const isLocalSupabaseUrl = (url: string) => /^https?:\/\/(127\.0\.0\.1|localhost|kong)(:|\/|$)/.test(url);

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 이벤트에서 차단할 이유와 주소를 뽑는다. 차단 대상이 아니면 null. */
export function extractBlock(event: unknown): { eventType: string; emails: string[]; reason: string } | null {
  if (!isRecord(event) || typeof event.type !== 'string' || !isRecord(event.data)) return null;
  const { to, bounce } = event.data;
  const emails = Array.isArray(to) ? to.filter((e): e is string => typeof e === 'string' && e.trim() !== '') : [];
  if (emails.length === 0) return null;

  if (event.type === 'email.complained') return { eventType: event.type, emails, reason: 'spam complaint' };
  if (event.type === 'email.bounced' && isRecord(bounce) && bounce.type === 'Permanent') {
    const subType = typeof bounce.subType === 'string' ? bounce.subType : 'unknown';
    return { eventType: event.type, emails, reason: `permanent bounce (${subType})` };
  }
  return null;
}

export async function handleRequest(req: Request, deps: WebhookDeps): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const body = await req.text();
  if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) return json(413, { error: 'too_large' });

  // 서명을 확인하기 전에는 본문을 해석하지 않는다.
  const verified = await verifySvixSignature({
    secret: deps.secret,
    id: req.headers.get('svix-id'),
    timestamp: req.headers.get('svix-timestamp'),
    signature: req.headers.get('svix-signature'),
    body,
    nowSeconds: deps.nowSeconds(),
  });
  if (!verified.ok) return json(401, { error: verified.reason });

  let event: unknown;
  try {
    event = JSON.parse(body);
  } catch {
    return json(400, { error: 'malformed' });
  }

  const block = extractBlock(event);
  if (!block) return json(200, { handled: false });

  const blocked = await deps.blockAddresses(req.headers.get('svix-id')!, block.eventType, block.emails, block.reason);
  return json(200, { handled: true, duplicate: blocked === -1, blocked: Math.max(blocked, 0) });
}
