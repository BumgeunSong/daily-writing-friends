-- 20261226000000_add_newsletter_email_change 되돌리기. 대기 중인 변경과 발송 기록이 지워진다.
-- 이미 확인된 주소 변경(users.email, 구독 행)은 그대로 남는다.
DROP FUNCTION IF EXISTS public.newsletter_email_change_cancel(uuid);
DROP FUNCTION IF EXISTS public.newsletter_email_change_confirm(uuid, uuid);
DROP FUNCTION IF EXISTS public.newsletter_email_change_request(uuid, text);
DROP TABLE IF EXISTS public.newsletter_email_change_sends;
DROP TABLE IF EXISTS public.newsletter_email_changes;
