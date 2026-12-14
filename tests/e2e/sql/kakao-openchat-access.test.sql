-- SQL tests for migration 20261213000000_add_kakao_openchat_and_relax_contact.
--
-- Run with:
--   docker exec -i supabase_db_DailyWritingFriends \
--     psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
--     < tests/e2e/sql/kakao-openchat-access.test.sql
--
-- 1) 빈 자리 한 행만 있고 실제 값은 들어 있지 않다.
-- 2) anon 은 읽을 수 없다.
-- 3) 로그인한 사용자는 읽기만 되고 INSERT/UPDATE/DELETE 는 거부된다.
-- 4) 행은 하나만 만들 수 있다.

BEGIN;

DO $$
BEGIN
  IF (SELECT count(*) FROM public.kakao_openchat) <> 1 THEN
    RAISE EXCEPTION 'kakao_openchat should have exactly one seed row';
  END IF;
  IF EXISTS (SELECT 1 FROM public.kakao_openchat WHERE link IS NOT NULL OR join_code IS NOT NULL) THEN
    RAISE EXCEPTION 'migration must not ship real link or join code';
  END IF;
END $$;

-- 행이 하나뿐인지: id 를 true 로 고정한 CHECK 때문에 두 번째 행은 만들 수 없다.
DO $$
BEGIN
  BEGIN
    INSERT INTO public.kakao_openchat (id) VALUES (false);
    RAISE EXCEPTION 'second row should have been rejected';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

-- 읽기 확인용 값은 이 트랜잭션 안에서만 쓰고 ROLLBACK 으로 지운다.
UPDATE public.kakao_openchat SET link = 'https://open.kakao.com/o/example', join_code = 'testcode';

-- anon: 읽기 거부
SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM 1 FROM public.kakao_openchat;
    RAISE EXCEPTION 'anon must not read kakao_openchat';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

-- authenticated: 읽기 허용
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF (SELECT join_code FROM public.kakao_openchat) <> 'testcode' THEN
    RAISE EXCEPTION 'authenticated should read kakao_openchat';
  END IF;
END $$;

-- authenticated: 쓰기 거부
DO $$
BEGIN
  BEGIN
    UPDATE public.kakao_openchat SET join_code = 'hacked';
    RAISE EXCEPTION 'authenticated must not UPDATE kakao_openchat';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.kakao_openchat (id) VALUES (false);
    RAISE EXCEPTION 'authenticated must not INSERT into kakao_openchat';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM public.kakao_openchat;
    RAISE EXCEPTION 'authenticated must not DELETE from kakao_openchat';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

ROLLBACK;
