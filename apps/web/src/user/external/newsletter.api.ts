import { FunctionsHttpError } from '@supabase/supabase-js';
import { Defect } from '@/shared/model/Defect';
import { EnvironmentFailure } from '@/shared/model/EnvironmentFailure';
import { getSupabaseClient } from '@/shared/external/supabaseClient';
import {
  type NewsletterLinkAction,
  type NewsletterLinkPurpose,
  type NewsletterStatus,
  type NewsletterToggleResult,
  type NewsletterToggleSource,
  parseNewsletterStatus,
  parseNewsletterToggleResult,
} from '@/user/utils/newsletter';

export interface NewsletterState {
  /** 지금 뉴스레터를 받는 주소(users.email). 없으면 빈 문자열. */
  email: string;
  hasEmail: boolean;
  status: NewsletterStatus;
}

/** 로그인한 사용자 본인의 구독 상태와 이메일 유무. RLS가 본인 행만 돌려준다. */
export async function fetchNewsletterState(userId: string): Promise<NewsletterState> {
  const client = getSupabaseClient();
  const [subscription, profile] = await Promise.all([
    client.from('newsletter_subscriptions').select('status').eq('user_id', userId).maybeSingle(),
    client.from('users').select('email').eq('id', userId).maybeSingle(),
  ]);
  if (subscription.error) throw subscription.error;
  if (profile.error) throw profile.error;
  const email = (profile.data?.email ?? '').trim();
  return {
    email,
    hasEmail: email !== '',
    status: parseNewsletterStatus(subscription.data?.status),
  };
}

/** 본인의 구독을 켜거나 끈다. 결과 상태를 돌려준다. 차단된 주소는 바뀌지 않고 'blocked'다. */
export async function setMyNewsletterSubscription(
  subscribed: boolean,
  source: NewsletterToggleSource,
): Promise<NewsletterToggleResult> {
  const { data, error } = await getSupabaseClient().rpc('set_my_newsletter_subscription', {
    p_subscribed: subscribed,
    p_source: source,
  });
  if (error) throw error;
  return parseNewsletterToggleResult(data);
}

const FUNCTION_NAME = 'newsletter-subscription';

type LinkFailure =
  | { kind: 'invalid' }
  | { kind: 'no_email' }
  | { kind: 'failed'; failure: Defect | EnvironmentFailure };

/** GET 응답에는 링크의 용도(purpose)가 있다. 화면은 이것으로 링크가 이 페이지의 것인지 가린다. */
export type NewsletterLinkInspection =
  | { kind: 'ok'; purpose: NewsletterLinkPurpose; status: NewsletterStatus; email?: string }
  | LinkFailure;

/** 버튼 POST 응답에는 용도가 없고 결과 상태만 있다. */
export type NewsletterActionResult = { kind: 'ok'; status: NewsletterStatus } | LinkFailure;

async function readErrorStatus(error: unknown): Promise<number | null> {
  return error instanceof FunctionsHttpError ? error.context.status : null;
}

function parseLinkPurpose(value: unknown): NewsletterLinkPurpose | null {
  return value === 'consent' || value === 'unsubscribe' || value === 'email_change' ? value : null;
}

/**
 * 원본 에러는 요청 URL(토큰이 든 쿼리)을 품고 있어 보고에 쓰지 않는다. 상태 코드만 남긴 새 에러를 만든다.
 * 응답 없이 끊긴 요청(네트워크)은 환경 실패, 서버가 낸 5xx는 결함이다.
 */
function toLinkFailure(status: number | null): Defect | EnvironmentFailure {
  return status === null
    ? new EnvironmentFailure('newsletter-subscription: request did not reach the server')
    : new Defect(`newsletter-subscription: server error status=${status}`);
}

function toFailure(errorStatus: number | null): LinkFailure {
  // 422는 링크는 맞지만 받을 이메일이 없는 계정. 그 밖의 4xx는 링크 문제(위조, 만료, 용도 불일치). 나머지는 일시 장애다.
  if (errorStatus === 422) return { kind: 'no_email' };
  return errorStatus !== null && errorStatus >= 400 && errorStatus < 500 ? { kind: 'invalid' } : { kind: 'failed', failure: toLinkFailure(errorStatus) };
}

function asRecord(data: unknown): Record<string, unknown> {
  return typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
}

/** 링크를 연 직후의 상태 확인. 서버는 아무것도 바꾸지 않는다. */
export async function inspectNewsletterLink(token: string): Promise<NewsletterLinkInspection> {
  const { data, error } = await getSupabaseClient().functions.invoke(
    `${FUNCTION_NAME}?token=${encodeURIComponent(token)}`,
    { method: 'GET' },
  );
  if (error) return toFailure(await readErrorStatus(error));
  const body = asRecord(data);
  const purpose = parseLinkPurpose(body.purpose);
  if (purpose === null) return { kind: 'invalid' };
  const status = parseNewsletterStatus(body.status);
  return typeof body.email === 'string' ? { kind: 'ok', purpose, status, email: body.email } : { kind: 'ok', purpose, status };
}

/** 페이지의 버튼. 이때만 서버가 상태를 바꾼다. */
export async function submitNewsletterLinkAction(
  token: string,
  action: NewsletterLinkAction,
): Promise<NewsletterActionResult> {
  const { data, error } = await getSupabaseClient().functions.invoke(FUNCTION_NAME, {
    method: 'POST',
    body: { token, action },
  });
  if (error) return toFailure(await readErrorStatus(error));
  return { kind: 'ok', status: parseNewsletterStatus(asRecord(data).status) };
}
