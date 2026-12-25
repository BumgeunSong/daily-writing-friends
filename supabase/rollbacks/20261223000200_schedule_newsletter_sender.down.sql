-- 20261223000200_schedule_newsletter_sender 되돌리기. pg_cron 확장 자체는 지우지 않는다.
DO $$
BEGIN
  PERFORM cron.unschedule('newsletter-send-tick');
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'newsletter-send-tick not unscheduled: %', SQLERRM;
END;
$$;
DROP FUNCTION IF EXISTS public.newsletter_tick();
