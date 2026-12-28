import type { CaptureResult } from 'posthog-js';
import { describe, expect, it } from 'vitest';
import { fakePosthog } from '.';

const pageview = (): CaptureResult => ({
  uuid: 'event-id',
  event: '$pageview',
  properties: { $current_url: '/boards' },
});

describe('fakePosthog', () => {
  const posthog = fakePosthog();

  it('초기화 전에는 상태가 비어 있다', () => {
    expect(posthog.initialization).toBeUndefined();
    expect(posthog.initializationCount).toBe(0);
    expect(posthog.sentEvents).toEqual([]);
  });

  it('init이 받은 key와 설정을 남긴다', async () => {
    const { default: client } = await import('posthog-js');
    client.init('phc_test', { autocapture: false });

    expect(posthog.initialization).toEqual({ key: 'phc_test', config: { autocapture: false } });
    expect(posthog.initializationCount).toBe(1);
  });

  it('capture가 받은 이벤트를 남긴다', async () => {
    const { default: client } = await import('posthog-js');
    client.capture('join_viewed', { source: 'preview' });

    expect(posthog.sentEvents).toEqual([
      { event: 'join_viewed', properties: { source: 'preview' } },
    ]);
  });

  it('초기화 설정의 before_send를 실행한다', async () => {
    const { default: client } = await import('posthog-js');
    client.init('phc_test', {
      before_send: (event) => ({ ...event, properties: { $current_url: '/boards' } }),
    });
    const result = posthog.beforeSend(pageview());

    expect(result.properties).toEqual({ $current_url: '/boards' });
  });

  it('초기화하지 않았으면 beforeSend가 던진다', () => {
    expect(() => posthog.beforeSend(pageview())).toThrow('before_send');
  });
});

describe('fakePosthog capture 실패 선언', () => {
  const posthog = fakePosthog({ capture: 'throw' });

  it('capture가 던지고 이벤트를 남기지 않는다', async () => {
    const { default: client } = await import('posthog-js');

    expect(() => client.capture('join_viewed', { source: 'preview' })).toThrow('PostHog capture 실패');
    expect(posthog.sentEvents).toEqual([]);
  });
});
