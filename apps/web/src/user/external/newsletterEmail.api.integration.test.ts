import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { sendEmailChangeCommand } from './newsletterEmail.api';
import { classifyFailure } from '@/shared/model/failureKind';
import { server } from '@/test/msw/server';

/** Seam under test: 함수 응답이 값(도메인 거절)과 던진 에러의 분류(환경, 결함)로 갈리는 경계. */

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';
const FUNCTION_URL = `${SUPABASE_URL}/functions/v1/newsletter-email-change`;

async function failureOf(status: number, body: Record<string, string>) {
  server.use(http.post(FUNCTION_URL, () => HttpResponse.json(body, { status })));
  return sendEmailChangeCommand({ action: 'resend' }).then(
    () => null,
    (error: unknown) => error,
  );
}

describe('sendEmailChangeCommand', () => {
  it('도메인 거절(422)은 던지지 않고 값으로 돌려준다', async () => {
    server.use(http.post(FUNCTION_URL, () => HttpResponse.json({ error: 'invalid_email' }, { status: 422 })));
    await expect(sendEmailChangeCommand({ action: 'request', email: 'x@y.z' })).resolves.toBe('invalid_email');
  });

  it('메일 발송 실패(502)는 환경 실패로 분류해 던진다', async () => {
    expect(classifyFailure(await failureOf(502, { error: 'mail_failed' }))).toBe('environment');
  });

  it('서버 오류(500)는 결함으로 분류해 던진다', async () => {
    expect(classifyFailure(await failureOf(500, { error: 'internal' }))).toBe('defect');
  });
});
