import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { type ApplyResult, type EmailChangeResult, handleRequest, json, type SubscriptionStatus } from './_handler.ts';

// 로그인 없이 부르는 공개 엔드포인트다(JWT 검증 끔). 호출자 인증은 서명 토큰이 맡는다.
// 서비스 키는 이 함수 안에서만 쓰고 응답에 싣지 않는다.
serve(async (req) => {
  try {
    const secret = Deno.env.get('NEWSLETTER_TOKEN_SECRET') ?? '';
    if (!secret) {
      console.error('newsletter-subscription: NEWSLETTER_TOKEN_SECRET not configured');
      return json(500, { error: 'server_misconfigured' });
    }

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false },
    });

    return await handleRequest(req, {
      secret,
      nowSeconds: () => Math.floor(Date.now() / 1000),
      readStatus: async (userId): Promise<SubscriptionStatus> => {
        const { data, error } = await supabase
          .from('newsletter_subscriptions')
          .select('status')
          .eq('user_id', userId)
          .maybeSingle();
        if (error) throw error;
        return (data?.status as SubscriptionStatus | undefined) ?? 'none';
      },
      readEmailChange: async (userId) => {
        const { data, error } = await supabase
          .from('newsletter_email_changes')
          .select('id, new_email')
          .eq('user_id', userId)
          .maybeSingle();
        if (error) throw error;
        return data ? { requestId: data.id as string, newEmail: data.new_email as string } : null;
      },
      confirmEmailChange: async (userId, requestId): Promise<EmailChangeResult> => {
        const { data, error } = await supabase.rpc('newsletter_email_change_confirm', {
          p_user_id: userId,
          p_request_id: requestId,
        });
        if (error) throw error;
        return data === 'confirmed' ? 'confirmed' : 'stale';
      },
      apply: async (userId, action, source): Promise<ApplyResult> => {
        const { data, error } = await supabase.rpc('newsletter_apply', {
          p_user_id: userId,
          p_action: action,
          p_source: source,
        });
        if (error) throw error;
        return data as ApplyResult;
      },
    });
  } catch (err) {
    console.error('newsletter-subscription: unhandled error', err instanceof Error ? err.stack : err);
    return json(500, { error: 'internal_error' });
  }
});
