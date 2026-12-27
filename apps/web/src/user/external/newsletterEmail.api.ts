import { FunctionsHttpError } from '@supabase/supabase-js';
import { z } from 'zod';
import { getSupabaseClient } from '@/shared/external/supabaseClient';
import { EnvironmentFailure } from '@/shared/model/EnvironmentFailure';
import { type EmailChangeRejection, REJECTED_OUTCOMES } from '@/user/utils/newsletterEmail';

const FUNCTION_NAME = 'newsletter-email-change';

/** 확인 메일을 기다리는 새 주소. 확인 전에는 지금 받는 주소(users.email)가 그대로다. */
export async function fetchPendingEmailChange(userId: string): Promise<string | null> {
  const { data, error } = await getSupabaseClient()
    .from('newsletter_email_changes')
    .select('new_email')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data?.new_email ?? null;
}

const outcomeSchema = z.object({ outcome: z.enum(['sent', 'canceled']) });
const errorSchema = z.object({ error: z.enum(REJECTED_OUTCOMES) });

const REJECTION_STATUSES = [409, 422, 429];
/** 메일 공급자가 발송을 거절했다. 사용자 입력 탓이 아니라 운영 환경 문제다. */
const MAIL_FAILED_STATUS = 502;

export type EmailChangeCommand = { action: 'request'; email: string } | { action: 'resend' } | { action: 'cancel' };

/**
 * 서버가 도메인 규칙으로 거절한 경우(429, 422, 409)는 값으로 돌려주고, 그 밖의 실패는 던진다.
 * 메일 발송 실패(502)는 EnvironmentFailure, 나머지는 분류 없는 에러로 던진다. 던진 에러는 전역 핸들러가 보고한다.
 */
export async function sendEmailChangeCommand(
  command: EmailChangeCommand,
): Promise<'sent' | 'canceled' | EmailChangeRejection> {
  const { data, error } = await getSupabaseClient().functions.invoke(FUNCTION_NAME, {
    method: 'POST',
    body: command,
  });
  if (!error) return outcomeSchema.parse(data).outcome;

  if (error instanceof FunctionsHttpError && REJECTION_STATUSES.includes(error.context.status)) {
    return errorSchema.parse(await error.context.json()).error;
  }
  if (error instanceof FunctionsHttpError && error.context.status === MAIL_FAILED_STATUS) {
    throw new EnvironmentFailure('newsletter-email-change: mail provider rejected the confirmation mail');
  }
  throw error;
}
