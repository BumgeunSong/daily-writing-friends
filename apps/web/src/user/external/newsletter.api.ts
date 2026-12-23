import { FunctionsHttpError } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/shared/external/supabaseClient';
import {
  type NewsletterLinkAction,
  type NewsletterLinkPurpose,
  type NewsletterStatus,
  type NewsletterToggleSource,
  parseNewsletterStatus,
} from '@/user/utils/newsletter';

export interface NewsletterState {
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
  return {
    hasEmail: (profile.data?.email ?? '').trim() !== '',
    status: parseNewsletterStatus(subscription.data?.status),
  };
}

/** 본인의 구독을 켜거나 끈다. 결과 상태를 돌려준다. 차단된 주소는 바뀌지 않고 'blocked'다. */
export async function setMyNewsletterSubscription(
  subscribed: boolean,
  source: NewsletterToggleSource,
): Promise<NewsletterStatus> {
  const { data, error } = await getSupabaseClient().rpc('set_my_newsletter_subscription', {
    p_subscribed: subscribed,
    p_source: source,
  });
  if (error) throw error;
  return parseNewsletterStatus(data);
}

const FUNCTION_NAME = 'newsletter-subscription';

export type NewsletterLinkResult =
  | { kind: 'ok'; purpose: NewsletterLinkPurpose; status: NewsletterStatus }
  | { kind: 'invalid' }
  | { kind: 'failed' };

async function readErrorStatus(error: unknown): Promise<number | null> {
  return error instanceof FunctionsHttpError ? error.context.status : null;
}

function toResult(data: unknown, errorStatus: number | null, hasError: boolean): NewsletterLinkResult {
  if (hasError) {
    // 4xx는 링크 문제(위조, 만료, 용도 불일치, 이메일 없음). 그 밖은 일시 장애다.
    return errorStatus !== null && errorStatus >= 400 && errorStatus < 500 ? { kind: 'invalid' } : { kind: 'failed' };
  }
  const body = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  const purpose: NewsletterLinkPurpose = body.purpose === 'unsubscribe' ? 'unsubscribe' : 'consent';
  return { kind: 'ok', purpose, status: parseNewsletterStatus(body.status) };
}

/** 링크를 연 직후의 상태 확인. 서버는 아무것도 바꾸지 않는다. */
export async function inspectNewsletterLink(token: string): Promise<NewsletterLinkResult> {
  const { data, error } = await getSupabaseClient().functions.invoke(
    `${FUNCTION_NAME}?token=${encodeURIComponent(token)}`,
    { method: 'GET' },
  );
  return toResult(data, await readErrorStatus(error), error !== null);
}

/** 페이지의 버튼. 이때만 서버가 상태를 바꾼다. */
export async function submitNewsletterLinkAction(
  token: string,
  action: NewsletterLinkAction,
): Promise<NewsletterLinkResult> {
  const { data, error } = await getSupabaseClient().functions.invoke(FUNCTION_NAME, {
    method: 'POST',
    body: { token, action },
  });
  return toResult(data, await readErrorStatus(error), error !== null);
}
