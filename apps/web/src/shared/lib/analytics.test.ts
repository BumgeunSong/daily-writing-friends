import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const posthogMock = vi.hoisted(() => ({
  init: vi.fn(),
  capture: vi.fn(),
}));

vi.mock('posthog-js', () => ({ default: posthogMock }));

const loadAnalytics = async () => import('./analytics');

const enableProductionAnalytics = () => {
  vi.stubEnv('PROD', true);
  vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test_key');
  vi.stubEnv('VITE_POSTHOG_HOST', 'https://eu.i.posthog.com');
};

const initOptions = async () => {
  const { initAnalytics } = await loadAnalytics();
  await initAnalytics();
  return posthogMock.init.mock.calls[0]?.[1];
};

beforeEach(() => {
  vi.resetModules();
  posthogMock.init.mockReset();
  posthogMock.capture.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('initAnalytics 초기화 조건', () => {
  it('key가 없으면 프로덕션 빌드여도 초기화하지 않는다', async () => {
    vi.stubEnv('PROD', true);
    vi.stubEnv('VITE_POSTHOG_KEY', '');

    const { initAnalytics } = await loadAnalytics();
    await initAnalytics();

    expect(posthogMock.init).not.toHaveBeenCalled();
  });

  it('프로덕션 빌드가 아니면 key가 있어도 초기화하지 않는다', async () => {
    vi.stubEnv('PROD', false);
    vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test_key');

    const { initAnalytics } = await loadAnalytics();
    await initAnalytics();

    expect(posthogMock.init).not.toHaveBeenCalled();
  });

  it('프로덕션 빌드에서 key가 있으면 한 번만 초기화한다', async () => {
    enableProductionAnalytics();

    const { initAnalytics } = await loadAnalytics();
    await initAnalytics();
    await initAnalytics();

    expect(posthogMock.init).toHaveBeenCalledTimes(1);
  });

  it('개인정보 약속에 맞는 설정으로 초기화한다', async () => {
    enableProductionAnalytics();

    const options = await initOptions();

    expect(options).toMatchObject({
      api_host: 'https://eu.i.posthog.com',
      capture_pageview: 'history_change',
      autocapture: false,
      disable_session_recording: true,
      disable_surveys: true,
      person_profiles: 'identified_only',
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

  it('before_send에서 페이지뷰 속성을 정리한다', async () => {
    enableProductionAnalytics();
    const options = await initOptions();
    const beforeSend = options?.before_send;
    if (typeof beforeSend !== 'function') throw new Error('before_send가 없다');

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
    const result = beforeSend(event);

    expect(result).toBe(event);
    expect(result?.properties).toEqual({
      $current_url: '/boards',
      $pathname: '/user/:id',
    });
  });
});

describe('captureEvent 실패 격리', () => {
  it('PostHog 클라이언트가 없으면 던지지 않고 아무것도 보내지 않는다', async () => {
    vi.stubEnv('PROD', true);
    vi.stubEnv('VITE_POSTHOG_KEY', '');

    const { captureEvent } = await loadAnalytics();

    expect(() => captureEvent('write_started', { board: 'book' })).not.toThrow();
    expect(posthogMock.capture).not.toHaveBeenCalled();
  });

  it('PostHog capture가 던져도 예외를 전파하지 않는다', async () => {
    enableProductionAnalytics();
    posthogMock.capture.mockImplementation(() => {
      throw new Error('blocked by ad blocker');
    });

    const { initAnalytics, captureEvent } = await loadAnalytics();
    await initAnalytics();

    expect(() => captureEvent('write_started', { board: 'book' })).not.toThrow();
  });

  it('보낼 속성도 전송 전에 쿼리와 제목을 정리한다', async () => {
    enableProductionAnalytics();

    const { initAnalytics, captureEvent } = await loadAnalytics();
    await initAnalytics();
    captureEvent('join_viewed', {
      entry_path: '/preview?utm_source=newsletter',
      page_title: '신청 안내',
      source: 'preview',
    });

    expect(posthogMock.capture).toHaveBeenCalledWith('join_viewed', {
      entry_path: '/preview',
      source: 'preview',
    });
  });
});
