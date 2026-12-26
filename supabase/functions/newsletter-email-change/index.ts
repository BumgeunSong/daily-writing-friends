import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { buildEmailChangeMail } from '../_shared/emailChangeMessage.ts';
import { createMailer, smtpConfigFromEnv } from '../_shared/mailer.ts';
import { messageConfigFromEnv } from '../_shared/newsletterMessage.ts';
import { handleRequest, json, type RequestOutcome } from './_handler.ts';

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
      requestChange: async (userId, email) => {
        const { data, error } = await supabase.rpc('newsletter_email_change_request', {
          p_user_id: userId,
          p_email: email,
        });
        if (error) throw error;
        const row = (data as Array<Record<string, unknown>>)[0];
        return {
          outcome: row.outcome as RequestOutcome,
          requestId: (row.request_id as string | null) ?? null,
          newEmail: (row.new_email as string | null) ?? null,
        };
      },
      cancelChange: async (userId) => {
        const { error } = await supabase.rpc('newsletter_email_change_cancel', { p_user_id: userId });
        if (error) throw error;
      },
      sendConfirmation: async (input) => {
        mailer = createMailer(smtpConfigFromEnv(env));
        await mailer.send(await buildEmailChangeMail(input, config, Math.floor(Date.now() / 1000)));
      },
    });
  } catch (err) {
    // 받는 사람 주소가 섞일 수 있어 오류 이름만 남긴다.
    console.error('newsletter-email-change: failed', err instanceof Error ? err.name : typeof err);
    return json(500, { error: 'internal_error' });
  } finally {
    mailer?.close();
  }
});
