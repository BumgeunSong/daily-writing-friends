import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { buildEmailChangeMail } from '../_shared/emailChangeMessage.ts';
import { createMailer, describeSendError, smtpConfigFromEnv } from '../_shared/mailer.ts';
import { messageConfigFromEnv } from '../_shared/newsletterMessage.ts';
import { handleRequest, json, REJECTED_OUTCOMES, type RequestResult } from './_handler.ts';

// 로그인한 사용자가 부른다. 게이트웨이가 JWT 서명을 확인하고, 이 함수가 사용자 id 를 다시 읽는다.
// OAuth 클라이언트 토큰(client_id 클레임)은 자기 주소가 아닌 계정의 메일 설정을 바꾸지 못하게 거부한다.
function bearerToken(req: Request): string {
  return (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '');
}

function isOAuthClientToken(token: string): boolean {
  try {
    const claims: unknown = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof claims === 'object' && claims !== null && 'client_id' in claims;
  } catch {
    return true;
  }
}

/** RPC 가 돌려준 행을 검증한다. 알 수 없는 결과를 거절 사유로 위장하지 않고 던져서 500 으로 드러낸다. */
function parseRequestRow(data: unknown): RequestResult {
  const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
  if (row?.outcome === 'sent' && typeof row.request_id === 'string' && typeof row.new_email === 'string') {
    return { outcome: 'sent', requestId: row.request_id, newEmail: row.new_email };
  }
  const rejected = REJECTED_OUTCOMES.find((outcome) => outcome === row?.outcome);
  if (rejected) return { outcome: rejected };
  throw new TypeError('unexpected newsletter_email_change_request result');
}

serve(async (req) => {
  let mailer: ReturnType<typeof createMailer> | undefined;
  try {
    const env = (name: string) => Deno.env.get(name);
    const config = messageConfigFromEnv(env);
    const supabase = createClient(env('SUPABASE_URL')!, env('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false },
    });

    return await handleRequest(req, {
      authenticate: async (request) => {
        const token = bearerToken(request);
        if (!token || isOAuthClientToken(token)) return null;
        const { data, error } = await supabase.auth.getUser(token);
        return error || !data.user ? null : data.user.id;
      },
      requestChange: async (userId, email): Promise<RequestResult> => {
        const { data, error } = await supabase.rpc('newsletter_email_change_request', {
          p_user_id: userId,
          p_email: email,
        });
        if (error) throw error;
        return parseRequestRow(data);
      },
      cancelChange: async (userId) => {
        const { error } = await supabase.rpc('newsletter_email_change_cancel', { p_user_id: userId });
        if (error) throw error;
      },
      sendConfirmation: async (input) => {
        mailer = createMailer(smtpConfigFromEnv(env));
        const mail = await buildEmailChangeMail(input, config, Math.floor(Date.now() / 1000));
        try {
          await mailer.send(mail);
          return 'sent';
        } catch (err) {
          console.error('newsletter-email-change: mail send failed', describeSendError(err));
          return 'failed';
        }
      },
    });
  } catch (err) {
    // 받는 사람 주소가 섞일 수 있어 오류 이름만 남긴다.
    const code = (err as { code?: unknown } | null)?.code;
    console.error('newsletter-email-change: failed', err instanceof Error ? err.name : typeof err, typeof code === 'string' ? code : '');
    return json(500, { error: 'internal_error' });
  } finally {
    mailer?.close();
  }
});
