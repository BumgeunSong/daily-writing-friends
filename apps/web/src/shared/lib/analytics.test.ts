import { describe, expect, it } from 'vitest';
import { fakeEnv, fakePosthog } from '@/test/doubles';

const loadAnalytics = async () => import('./analytics');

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
      });
    });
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
