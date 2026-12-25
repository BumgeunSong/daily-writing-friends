import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createMailer, smtpConfigFromEnv } from '../_shared/mailer.ts';
import { messageConfigFromEnv } from '../_shared/newsletterMessage.ts';
import { type ClaimedDelivery, runTick } from './_worker.ts';

// 발송 대기열 워커. pg_cron 이 1분마다 부르고(action: tick), MCP 의 테스트 발송이 campaignId 를 붙여 부른다.
// 호출자는 service_role 이어야 한다. 게이트웨이가 JWT 서명을 확인하고 이 함수가 role 클레임을 다시 확인한다.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isServiceRole(req: Request): boolean {
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  try {
    const claims: unknown = JSON.parse(atob(token.split('.')[1]));
    return typeof claims === 'object' && claims !== null && (claims as { role?: unknown }).role === 'service_role';
  } catch {
    return false;
  }
}

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!isServiceRole(req)) return new Response('Forbidden', { status: 403 });

  let mailer: ReturnType<typeof createMailer> | undefined;
  try {
    const body = (await req.json().catch(() => ({}))) as { action?: unknown; campaignId?: unknown };
    if (body.action !== 'tick') return json(400, { error: 'unknown_action' });
    if (body.campaignId !== undefined && !(typeof body.campaignId === 'string' && UUID.test(body.campaignId))) {
      return json(400, { error: 'invalid_campaign_id' });
    }

    const env = (name: string) => Deno.env.get(name);
    const config = messageConfigFromEnv(env);
    const supabase = createClient(env('SUPABASE_URL')!, env('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false },
    });
    mailer = createMailer(smtpConfigFromEnv(env));

    const result = await runTick(
      {
        config,
        nowSeconds: () => Math.floor(Date.now() / 1000),
        send: (mail) => mailer!.send(mail),
        claim: async (limit, campaignId) => {
          const { data, error } = await supabase.rpc('newsletter_claim_batch', {
            p_limit: limit,
            p_campaign_id: campaignId ?? null,
          });
          if (error) throw error;
          return (data as Array<Record<string, unknown>>).map(
            (row): ClaimedDelivery => ({
              campaignId: row.campaign_id as string,
              userId: row.user_id as string,
              email: row.email as string,
              kind: row.kind as string,
              subject: row.subject as string,
              html: row.html as string,
              textBody: row.text_body as string,
              attempts: row.attempts as number,
            }),
          );
        },
        complete: async (delivery, outcome) => {
          const { error } = await supabase.rpc('newsletter_complete_delivery', {
            p_campaign_id: delivery.campaignId,
            p_user_id: delivery.userId,
            p_ok: outcome.ok,
            p_error: outcome.ok ? null : outcome.error,
            p_permanent: outcome.ok ? false : outcome.permanent,
          });
          if (error) throw error;
        },
      },
      { campaignId: body.campaignId as string | undefined },
    );
    return json(200, result as unknown as Record<string, unknown>);
  } catch (err) {
    // 받는 사람 주소나 본문이 섞일 수 있어 오류 이름만 남긴다.
    console.error('newsletter-send: failed', err instanceof Error ? err.name : typeof err);
    return json(500, { error: 'internal_error' });
  } finally {
    mailer?.close();
  }
});
