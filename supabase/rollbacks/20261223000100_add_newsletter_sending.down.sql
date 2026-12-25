-- 20261223000100_add_newsletter_sending 되돌리기. supabase/migrations 밖에 두어 자동으로 적용되지 않는다.
-- 캠페인과 발송 기록이 모두 사라진다. 운영에서 쓰기 전에 세 테이블을 백업한다.
-- 차단(blocked) 상태의 구독 행은 지우지 않고 수신 거부(unsubscribed)로 바꿔 보낸 적 없는 주소로 되돌아가지 않게 한다.
SET lock_timeout = '5s';
DROP FUNCTION IF EXISTS public.newsletter_block_addresses(text, text, text[], text);
DROP FUNCTION IF EXISTS public.newsletter_complete_delivery(uuid, uuid, boolean, text, boolean);
DROP FUNCTION IF EXISTS public.newsletter_claim_batch(integer, uuid);
DROP FUNCTION IF EXISTS public.newsletter_enqueue_test(text, text, text, text);
DROP FUNCTION IF EXISTS public.newsletter_enqueue(text, text, text, text, text, text, integer);
DROP FUNCTION IF EXISTS public.newsletter_audience(text);
DROP FUNCTION IF EXISTS public.newsletter_cancel(text, boolean);
DROP FUNCTION IF EXISTS public.newsletter_consent_reminder_interval();
DROP FUNCTION IF EXISTS public.newsletter_address_suppressed(text);
DROP FUNCTION IF EXISTS public.newsletter_is_quiet_hours(timestamptz);
DROP TABLE IF EXISTS public.newsletter_webhook_events;
DROP TABLE IF EXISTS public.newsletter_deliveries;
DROP TABLE IF EXISTS public.newsletter_campaigns;
DROP INDEX IF EXISTS public.newsletter_subscriptions_address_idx;

UPDATE public.newsletter_subscriptions
SET status = 'unsubscribed', unsubscribed_at = coalesce(blocked_at, now()), unsubscribe_source = 'mail_link'
WHERE status = 'blocked';
DELETE FROM public.newsletter_subscription_events WHERE action = 'block' OR source = 'webhook';

ALTER TABLE public.newsletter_subscriptions DROP COLUMN IF EXISTS blocked_at, DROP COLUMN IF EXISTS blocked_reason;
ALTER TABLE public.newsletter_subscription_events
  DROP CONSTRAINT IF EXISTS newsletter_subscription_events_action_check,
  DROP CONSTRAINT IF EXISTS newsletter_subscription_events_source_check;
ALTER TABLE public.newsletter_subscription_events
  ADD CONSTRAINT newsletter_subscription_events_action_check CHECK (action IN ('subscribe', 'unsubscribe')),
  ADD CONSTRAINT newsletter_subscription_events_source_check
    CHECK (source IN ('settings', 'signup_form', 'mail_link', 'mail_app'));
RESET lock_timeout;
