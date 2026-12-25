-- 발송 대기열을 1분마다 비우는 백그라운드 작업.
-- pg_cron 이 newsletter_tick() 을 부르고, 이 함수가 pg_net 으로 Edge Function(newsletter-send)을 깨운다.
-- 한 번에 얼마나 보낼지(묶음 크기)는 Edge Function 의 상수가 정한다. 야간 일시 중지도 DB 가 정한다.
--
-- pg_cron 을 켤 수 없는 환경(권한, 미지원)에서도 마이그레이션이 깨지지 않게 예외를 경고로 바꾼다.
-- 이 경우 대시보드에서 pg_cron 을 켜고 아래 DO 블록의 cron.schedule 한 줄만 직접 실행한다.
--
-- 롤백: supabase/rollbacks/20261223000200_schedule_newsletter_sender.down.sql

CREATE OR REPLACE FUNCTION public.newsletter_tick()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- 야간이거나 보낼 건이 없으면 Edge Function 을 깨우지 않는다(월 4만 번의 빈 호출을 줄인다).
  IF public.newsletter_is_quiet_hours() THEN
    RETURN;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.newsletter_deliveries d
    WHERE (d.status = 'pending' AND d.next_attempt_at <= now())
       OR (d.status = 'sending' AND d.claimed_at < now() - interval '10 minutes' AND d.attempts < 3)
  ) THEN
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := get_app_config('edge_function_url') || '/newsletter-send',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || get_app_config('service_role_key')
    ),
    body := jsonb_build_object('action', 'tick'),
    timeout_milliseconds := 55000
  );
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'newsletter_tick failed: %', SQLERRM;
END;
$$;

REVOKE ALL ON FUNCTION public.newsletter_tick() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newsletter_tick() TO service_role;

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  PERFORM cron.schedule('newsletter-send-tick', '* * * * *', 'SELECT public.newsletter_tick()');
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'newsletter-send-tick not scheduled (pg_cron unavailable): %', SQLERRM;
END;
$$;
