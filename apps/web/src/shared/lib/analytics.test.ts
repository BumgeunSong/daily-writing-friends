import { describe, expect, it } from 'vitest';
import { fakeEnv, fakePosthog } from '@/test/doubles';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';

const loadAnalytics = async () => import('./analytics');
const loadAuthAnalytics = async () => import('@/shared/auth/authAnalytics');

const declareProductionAnalytics = (): void => {
  fakeEnv({
    PROD: true,
    VITE_POSTHOG_KEY: 'phc_test_key',
    VITE_POSTHOG_HOST: 'https://eu.i.posthog.com',
  });
};

describe('initAnalytics 초기화 조건', () => {
  describe('key가 없으면', () => {
    fakeEnv({ PROD: true, VITE_POSTHOG_KEY: '' });
    const posthog = fakePosthog();

    it('프로덕션 빌드여도 초기화하지 않는다', async () => {
      const { initAnalytics } = await loadAnalytics();
      await initAnalytics();

      expect(posthog.initialization).toBeUndefined();
    });
  });

  describe('프로덕션 빌드가 아니면', () => {
    fakeEnv({ PROD: false, VITE_POSTHOG_KEY: 'phc_test_key' });
    const posthog = fakePosthog();

    it('key가 있어도 초기화하지 않는다', async () => {
      const { initAnalytics } = await loadAnalytics();
      await initAnalytics();

      expect(posthog.initialization).toBeUndefined();
    });
  });

  describe('프로덕션 빌드에 key가 있으면', () => {
    declareProductionAnalytics();
    const posthog = fakePosthog();

    it('한 번만 초기화한다', async () => {
      const { initAnalytics } = await loadAnalytics();
      await initAnalytics();
      await initAnalytics();

      expect(posthog.initializationCount).toBe(1);
    });

    it('개인정보 약속에 맞는 설정으로 초기화한다', async () => {
      const { initAnalytics } = await loadAnalytics();
      await initAnalytics();

      expect(posthog.initialization?.config).toMatchObject({
        api_host: 'https://eu.i.posthog.com',
        capture_pageview: 'history_change',
        autocapture: false,
        disable_session_recording: true,
        disable_surveys: true,
        person_profiles: 'identified_only',
      });
    });
  });
});

describe('sanitizeAnalyticsProperties', () => {
  it('제목, referrer, 호스트, 쿼리, 사용자 ID를 이벤트 속성에서 걷어낸다', async () => {
    const { sanitizeAnalyticsProperties } = await loadAnalytics();

    const sanitized = sanitizeAnalyticsProperties({
      title: '비밀 제목',
      $title: '비밀 제목',
      page_title: '비밀 제목',
      $current_url:
        'https://daily-writing-friends.com/user/123e4567-e89b-12d3-a456-426614174000?email=me@example.com#secret',
      $pathname: '/user/123e4567-e89b-12d3-a456-426614174000',
      $session_entry_url: 'https://daily-writing-friends.com/boards?q=secret',
      $session_entry_pathname: '/boards',
      $referrer: 'https://www.google.com/search?q=user+typed+text',
      $referring_domain: 'www.google.com',
      $host: 'daily-writing-friends.com',
      $browser: 'Chrome',
    });

    expect(sanitized).toEqual({
      $current_url: '/user/:id',
      $pathname: '/user/:id',
      $session_entry_url: '/boards',
      $session_entry_pathname: '/boards',
      $browser: 'Chrome',
    });
  });

  describe('before_send', () => {
    declareProductionAnalytics();
    const posthog = fakePosthog();

    it('페이지뷰 속성을 정리한다', async () => {
      const { initAnalytics } = await loadAnalytics();
      await initAnalytics();

      const event = {
        uuid: 'event-id',
        event: '$pageview',
        properties: {
          title: '비밀 제목',
          $current_url: 'https://daily-writing-friends.com/boards?q=secret',
          $pathname: '/user/123e4567-e89b-12d3-a456-426614174000',
          $referrer: 'https://www.google.com/search?q=secret',
        },
      };
      const result = posthog.beforeSend(event);

      expect(result).toBe(event);
      expect(result.properties).toEqual({
        $current_url: '/boards',
        $pathname: '/user/:id',
        is_standalone: false,
        platform: 'desktop',
      });
    });
  });
});

describe('표시 모드 속성은 이벤트 수를 바꾸지 않는다', () => {
  declareProductionAnalytics();
  const posthog = fakePosthog();

  it('captureEvent 한 번은 capture 한 번이고 identify도 늘지 않는다', async () => {
    const { initAnalytics, captureEvent, identifyUser } = await loadAnalytics();
    await initAnalytics();
    identifyUser(USER_ID);
    captureEvent('write_started', { board: 'book' });
    captureEvent('write_submitted');

    expect(posthog.sentEvents.map((sent) => sent.event)).toEqual([
      'write_started',
      'write_submitted',
    ]);
    expect(posthog.identifications).toHaveLength(1);
    expect(posthog.personPropertyUpdates).toEqual([]);
  });
});

describe('captureEvent 실패 격리', () => {
  describe('PostHog 클라이언트가 없으면', () => {
    fakeEnv({ PROD: true, VITE_POSTHOG_KEY: '' });
    const posthog = fakePosthog();

    it('던지지 않고 아무것도 보내지 않는다', async () => {
      const { captureEvent } = await loadAnalytics();

      expect(() => captureEvent('write_started', { board: 'book' })).not.toThrow();
      expect(posthog.sentEvents).toEqual([]);
    });
  });

  describe('PostHog capture가 던지면', () => {
    declareProductionAnalytics();
    fakePosthog({ capture: 'throw' });

    it('예외를 전파하지 않는다', async () => {
      const { initAnalytics, captureEvent } = await loadAnalytics();
      await initAnalytics();

      expect(() => captureEvent('write_started', { board: 'book' })).not.toThrow();
    });
  });

  describe('보낼 속성도', () => {
    declareProductionAnalytics();
    const posthog = fakePosthog();

    it('전송 전에 쿼리와 제목을 정리한다', async () => {
      const { initAnalytics, captureEvent } = await loadAnalytics();
      await initAnalytics();
      captureEvent('join_viewed', {
        entry_path: '/preview?utm_source=newsletter',
        page_title: '신청 안내',
        source: 'preview',
      });

      expect(posthog.sentEvents).toEqual([
        {
          event: 'join_viewed',
          properties: { entry_path: '/preview', source: 'preview' },
        },
      ]);
    });
  });
});

describe('identifyUser', () => {
  describe('프로덕션 분석이 초기화되었을 때', () => {
    declareProductionAnalytics();
    const posthog = fakePosthog();

    it('내부 사용자 ID만 distinct id로 보내고 person 속성은 보내지 않는다', async () => {
      const { initAnalytics, identifyUser } = await loadAnalytics();
      await initAnalytics();
      identifyUser(USER_ID);

      expect(posthog.identifications).toEqual([{ distinctId: USER_ID, extraArgs: [] }]);
      expect(posthog.personPropertyUpdates).toEqual([]);
    });

    it('같은 사용자의 세션 이벤트와 토큰 갱신으로는 다시 식별하지 않는다', async () => {
      const { initAnalytics } = await loadAnalytics();
      const { syncAuthAnalytics } = await loadAuthAnalytics();
      await initAnalytics();

      syncAuthAnalytics('INITIAL_SESSION', { uid: USER_ID });
      syncAuthAnalytics('SIGNED_IN', { uid: USER_ID });
      syncAuthAnalytics('TOKEN_REFRESHED', { uid: USER_ID });
      syncAuthAnalytics('USER_UPDATED', { uid: USER_ID });

      expect(posthog.identifications).toEqual([{ distinctId: USER_ID, extraArgs: [] }]);
    });

    it('초기화가 끝나기 전에 불러도 초기화 뒤에 적용된다', async () => {
      const { initAnalytics, identifyUser } = await loadAnalytics();
      const initPromise = initAnalytics();
      identifyUser(USER_ID);
      await initPromise;

      expect(posthog.identifications).toEqual([{ distinctId: USER_ID, extraArgs: [] }]);
    });

    it('UUID가 아닌 값은 이메일이나 이름이어도 보내지 않는다', async () => {
      const { initAnalytics, identifyUser } = await loadAnalytics();
      await initAnalytics();
      identifyUser('me@example.com');
      identifyUser('김철수');

      expect(posthog.identifications).toEqual([]);
    });
  });

  describe('PostHog identify가 던지면', () => {
    declareProductionAnalytics();
    const posthog = fakePosthog({ identify: 'throw' });

    it('예외를 전파하지 않는다', async () => {
      const { initAnalytics, identifyUser } = await loadAnalytics();
      await initAnalytics();

      expect(() => identifyUser(USER_ID)).not.toThrow();
      expect(posthog.personPropertyUpdates).toEqual([]);
    });
  });

  describe('PostHog 초기화가 던지면', () => {
    declareProductionAnalytics();
    const posthog = fakePosthog({ init: 'throw' });

    it('대기 중인 식별을 버리고 던지지 않는다', async () => {
      const { initAnalytics, identifyUser } = await loadAnalytics();
      const initPromise = initAnalytics();
      identifyUser(USER_ID);
      await initPromise;

      expect(posthog.identifications).toEqual([]);
      expect(() => identifyUser(USER_ID)).not.toThrow();
    });
  });

  describe('PostHog 클라이언트가 없으면', () => {
    fakeEnv({ PROD: true, VITE_POSTHOG_KEY: '' });
    const posthog = fakePosthog();

    it('던지지 않고 아무것도 하지 않는다', async () => {
      const { identifyUser } = await loadAnalytics();

      expect(() => identifyUser(USER_ID)).not.toThrow();
      expect(posthog.identifications).toEqual([]);
    });
  });
});

describe('resetAnalytics', () => {
  describe('프로덕션 분석이 초기화되었을 때', () => {
    declareProductionAnalytics();
    const posthog = fakePosthog();

    it('로그아웃하면 이전 사용자의 연결을 끊는다', async () => {
      const { initAnalytics } = await loadAnalytics();
      const { syncAuthAnalytics } = await loadAuthAnalytics();
      await initAnalytics();

      syncAuthAnalytics('SIGNED_IN', { uid: USER_ID });
      syncAuthAnalytics('SIGNED_OUT', null);

      expect(posthog.resetCount).toBe(1);
    });

    it('로그아웃한 뒤 새 사용자가 로그인하면 새 사용자로 식별한다', async () => {
      const { initAnalytics } = await loadAnalytics();
      const { syncAuthAnalytics } = await loadAuthAnalytics();
      await initAnalytics();

      syncAuthAnalytics('SIGNED_IN', { uid: USER_ID });
      syncAuthAnalytics('SIGNED_OUT', null);
      syncAuthAnalytics('SIGNED_IN', { uid: OTHER_USER_ID });

      expect(posthog.identifications.map(({ distinctId }) => distinctId)).toEqual([
        USER_ID,
        OTHER_USER_ID,
      ]);
      expect(posthog.resetCount).toBe(1);
    });

    it('로그아웃 없이 다른 사용자로 바뀌면 이전 사용자를 먼저 reset한다', async () => {
      const { initAnalytics } = await loadAnalytics();
      const { syncAuthAnalytics } = await loadAuthAnalytics();
      await initAnalytics();

      syncAuthAnalytics('SIGNED_IN', { uid: USER_ID });
      syncAuthAnalytics('SIGNED_IN', { uid: OTHER_USER_ID });

      expect(posthog.resetCount).toBe(1);
      expect(posthog.identifications.map(({ distinctId }) => distinctId)).toEqual([
        USER_ID,
        OTHER_USER_ID,
      ]);
    });

    it('미로그인 첫 세션에서는 reset을 부르지 않는다', async () => {
      const { initAnalytics } = await loadAnalytics();
      const { syncAuthAnalytics } = await loadAuthAnalytics();
      await initAnalytics();

      syncAuthAnalytics('INITIAL_SESSION', null);

      expect(posthog.resetCount).toBe(0);
    });

    it('초기화 중에 로그아웃해도 초기화 뒤에 reset을 적용한다', async () => {
      const { initAnalytics, resetAnalytics } = await loadAnalytics();
      const initPromise = initAnalytics();
      resetAnalytics();
      await initPromise;

      expect(posthog.resetCount).toBe(1);
    });
  });

  describe('PostHog reset이 던지면', () => {
    declareProductionAnalytics();
    fakePosthog({ reset: 'throw' });

    it('예외를 전파하지 않는다', async () => {
      const { initAnalytics, resetAnalytics } = await loadAnalytics();
      await initAnalytics();

      expect(() => resetAnalytics()).not.toThrow();
    });
  });

  describe('PostHog 클라이언트가 없으면', () => {
    fakeEnv({ PROD: false, VITE_POSTHOG_KEY: 'phc_test_key' });
    const posthog = fakePosthog();

    it('던지지 않고 아무것도 하지 않는다', async () => {
      const { resetAnalytics } = await loadAnalytics();

      expect(() => resetAnalytics()).not.toThrow();
      expect(posthog.resetCount).toBe(0);
    });
  });
});
