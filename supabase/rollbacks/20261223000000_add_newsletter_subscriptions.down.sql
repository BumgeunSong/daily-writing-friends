-- 20261223000000_add_newsletter_subscriptions 되돌리기. supabase/migrations 밖에 두어 자동으로 적용되지 않는다.
-- 구독 기록이 모두 사라진다. 운영에서 쓰기 전에 두 테이블을 백업한다.
SET lock_timeout = '5s';
DROP FUNCTION IF EXISTS public.set_my_newsletter_subscription(boolean, text);
DROP FUNCTION IF EXISTS public.newsletter_apply(uuid, text, text);
DROP TABLE IF EXISTS public.newsletter_subscription_events;
DROP TABLE IF EXISTS public.newsletter_subscriptions;
RESET lock_timeout;
