-- 뉴스레터 수신 동의와 수신 거부.
--
-- 상태는 세 가지다. 미응답은 행이 없는 상태다.
--   subscribed   구독 중
--   unsubscribed 수신 거부(설정에서 끈 것, 메일 링크, 메일 앱 원클릭 모두 같은 상태)
--   blocked      반송이나 스팸 신고로 보내기를 멈춘 주소. 후속 이슈의 웹훅이 설정한다. 자동으로 되살리지 않는다.
--
-- 쓰기는 모두 함수 두 개를 거친다.
--   newsletter_apply          service_role 전용. 로그인 없는 공개 엔드포인트(Edge Function)가 부른다.
--   set_my_newsletter_subscription  로그인한 사용자 본인의 토글(설정, 가입 폼).
-- 상태 전이 규칙이 한 곳(newsletter_apply)에만 있어서 두 경로의 결과가 같다.

SET lock_timeout = '5s';

CREATE TABLE public.newsletter_subscriptions (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('subscribed', 'unsubscribed', 'blocked')),
  consented_at TIMESTAMPTZ,
  consent_source TEXT CHECK (consent_source IN ('settings', 'signup_form', 'mail_link')),
  unsubscribed_at TIMESTAMPTZ,
  unsubscribe_source TEXT CHECK (unsubscribe_source IN ('settings', 'mail_link', 'mail_app')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 동의와 수신 거부를 한 건씩 쌓아 두는 기록. 상태가 실제로 바뀐 때만 쌓는다.
CREATE TABLE public.newsletter_subscription_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('subscribe', 'unsubscribe')),
  source TEXT NOT NULL CHECK (source IN ('settings', 'signup_form', 'mail_link', 'mail_app')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX newsletter_subscription_events_user_id_idx
  ON public.newsletter_subscription_events (user_id, created_at);

ALTER TABLE public.newsletter_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscription_events ENABLE ROW LEVEL SECURITY;

-- 본인 행만 읽는다(설정 토글). 쓰기 정책은 없다. 쓰기는 아래 함수만 거친다.
CREATE POLICY newsletter_subscriptions_select_own
  ON public.newsletter_subscriptions
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- 기록 테이블은 정책이 없어서 service_role 만 읽고 쓴다.
REVOKE ALL ON public.newsletter_subscriptions FROM anon, authenticated;
REVOKE ALL ON public.newsletter_subscription_events FROM anon, authenticated;
GRANT SELECT ON public.newsletter_subscriptions TO authenticated;
GRANT ALL ON public.newsletter_subscriptions TO service_role;
GRANT ALL ON public.newsletter_subscription_events TO service_role;

SELECT public.deny_oauth_client_writes('public.newsletter_subscriptions');
SELECT public.deny_oauth_client_writes('public.newsletter_subscription_events');

-- 상태 전이 규칙. 결과 상태를 돌려준다.
--   'subscribed' | 'unsubscribed' | 'blocked' | 'no_email'(사용자가 없거나 이메일이 없다)
-- subscribe:   없음/수신 거부 -> 구독 중. 구독 중이면 그대로(동의 시각을 지키려고 덮어쓰지 않는다). 차단이면 되살리지 않는다.
-- unsubscribe: 없음/구독 중 -> 수신 거부. 이미 거부면 그대로. 차단이면 차단을 지킨다.
CREATE OR REPLACE FUNCTION public.newsletter_apply(p_user_id uuid, p_action text, p_source text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text;
  v_status text;
  v_changed boolean;
BEGIN
  IF p_action NOT IN ('subscribe', 'unsubscribe') THEN
    RAISE EXCEPTION 'invalid action: %', p_action USING ERRCODE = '22023';
  END IF;

  SELECT btrim(u.email) INTO v_email FROM public.users u WHERE u.id = p_user_id;
  IF v_email IS NULL OR v_email = '' THEN
    RETURN 'no_email';
  END IF;

  IF p_action = 'subscribe' THEN
    INSERT INTO public.newsletter_subscriptions AS s
      (user_id, email, status, consented_at, consent_source)
    VALUES (p_user_id, v_email, 'subscribed', now(), p_source)
    ON CONFLICT (user_id) DO UPDATE
      SET email = EXCLUDED.email,
          status = 'subscribed',
          consented_at = now(),
          consent_source = EXCLUDED.consent_source,
          unsubscribed_at = NULL,
          unsubscribe_source = NULL,
          updated_at = now()
      WHERE s.status = 'unsubscribed'
    RETURNING true INTO v_changed;
  ELSE
    INSERT INTO public.newsletter_subscriptions AS s
      (user_id, email, status, unsubscribed_at, unsubscribe_source)
    VALUES (p_user_id, v_email, 'unsubscribed', now(), p_source)
    ON CONFLICT (user_id) DO UPDATE
      SET status = 'unsubscribed',
          unsubscribed_at = now(),
          unsubscribe_source = EXCLUDED.unsubscribe_source,
          updated_at = now()
      WHERE s.status = 'subscribed'
    RETURNING true INTO v_changed;
  END IF;

  IF v_changed THEN
    INSERT INTO public.newsletter_subscription_events (user_id, email, action, source)
    VALUES (p_user_id, v_email, p_action, p_source);
  END IF;

  SELECT s.status INTO v_status FROM public.newsletter_subscriptions s WHERE s.user_id = p_user_id;
  RETURN v_status;
END;
$$;

-- 로그인한 사용자 본인의 토글. 설정(settings)과 가입 폼(signup_form)이 부른다.
-- SECURITY DEFINER 는 RESTRICTIVE 정책을 우회하므로 OAuth 토큰(client_id 클레임)을 여기서 직접 거부한다.
CREATE OR REPLACE FUNCTION public.set_my_newsletter_subscription(p_subscribed boolean, p_source text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF ((SELECT auth.jwt()) ->> 'client_id') IS NOT NULL THEN
    RAISE EXCEPTION 'oauth clients cannot change newsletter subscription' USING ERRCODE = '42501';
  END IF;
  IF p_source NOT IN ('settings', 'signup_form') THEN
    RAISE EXCEPTION 'invalid source: %', p_source USING ERRCODE = '22023';
  END IF;

  RETURN public.newsletter_apply(
    v_uid,
    CASE WHEN p_subscribed THEN 'subscribe' ELSE 'unsubscribe' END,
    p_source
  );
END;
$$;

REVOKE ALL ON FUNCTION public.newsletter_apply(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newsletter_apply(uuid, text, text) TO service_role;
REVOKE ALL ON FUNCTION public.set_my_newsletter_subscription(boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_newsletter_subscription(boolean, text) TO authenticated, service_role;

RESET lock_timeout;
