import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleRequest, isLocalOnlyWebhookSecret, isLocalSupabaseUrl } from './_handler.ts';

// Resend 웹훅 수신. 외부 서비스가 부르므로 Supabase JWT 가 없다(JWT 검증 끔).
// 호출자 인증은 Svix 서명(NEWSLETTER_WEBHOOK_SECRET)이 맡는다.
serve(async (req) => {
  try {
    const secret = Deno.env.get('NEWSLETTER_WEBHOOK_SECRET')?.trim() ?? '';
    if (!secret) {
      console.error('newsletter-webhook: NEWSLETTER_WEBHOOK_SECRET not configured');
      return new Response(JSON.stringify({ error: 'server_misconfigured' }), { status: 500 });
    }
    // .env.example 의 로컬 전용 공개 비밀이 로컬이 아닌 환경에서 쓰이면 누구나 서명을 만들 수 있다. 시작하지 않는다.
    if (isLocalOnlyWebhookSecret(secret) && !isLocalSupabaseUrl(Deno.env.get('SUPABASE_URL') ?? '')) {
      console.error('newsletter-webhook: local-only NEWSLETTER_WEBHOOK_SECRET in a non-local environment');
      return new Response(JSON.stringify({ error: 'server_misconfigured' }), { status: 500 });
    }
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false },
    });
    return await handleRequest(req, {
      secret,
      nowSeconds: () => Math.floor(Date.now() / 1000),
      blockAddresses: async (svixId, eventType, emails, reason) => {
        const { data, error } = await supabase.rpc('newsletter_block_addresses', {
          p_svix_id: svixId,
          p_event_type: eventType,
          p_emails: emails,
          p_reason: reason,
        });
        if (error) throw error;
        return data as number;
      },
    });
  } catch (err) {
    console.error('newsletter-webhook: failed', err instanceof Error ? err.name : typeof err);
    // 5xx 이면 Resend 가 다시 보낸다.
    return new Response(JSON.stringify({ error: 'internal_error' }), { status: 500 });
  }
});
