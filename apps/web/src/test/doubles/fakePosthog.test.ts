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

  it('identify가 받은 distinct id와 나머지 인자를 남긴다', async () => {
    const { default: client } = await import('posthog-js');
    client.identify('user-id');

    expect(posthog.identifications).toEqual([{ distinctId: 'user-id', extraArgs: [] }]);
  });

  it('reset 성공 횟수를 센다', async () => {
    const { default: client } = await import('posthog-js');
    client.reset();

    expect(posthog.resetCount).toBe(1);
  });

  it('setPersonProperties가 받은 인자를 남긴다', async () => {
    const { default: client } = await import('posthog-js');
    client.setPersonProperties({ plan: 'free' });

    expect(posthog.personPropertyUpdates).toEqual([[{ plan: 'free' }]]);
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

describe('fakePosthog identify 실패 선언', () => {
  const posthog = fakePosthog({ identify: 'throw' });

  it('identify가 던지고 식별을 남기지 않는다', async () => {
    const { default: client } = await import('posthog-js');

    expect(() => client.identify('user-id')).toThrow('PostHog identify 실패');
    expect(posthog.identifications).toEqual([]);
  });
});

describe('fakePosthog reset 실패 선언', () => {
  const posthog = fakePosthog({ reset: 'throw' });

  it('reset이 던지고 횟수를 늘리지 않는다', async () => {
    const { default: client } = await import('posthog-js');

    expect(() => client.reset()).toThrow('PostHog reset 실패');
    expect(posthog.resetCount).toBe(0);
  });
});

describe('fakePosthog init 실패 선언', () => {
  const posthog = fakePosthog({ init: 'throw' });

  it('init이 던지고 초기화를 남기지 않는다', async () => {
    const { default: client } = await import('posthog-js');

    expect(() => client.init('phc_test')).toThrow('PostHog init 실패');
    expect(posthog.initialization).toBeUndefined();
    expect(posthog.initializationCount).toBe(0);
  });
});
