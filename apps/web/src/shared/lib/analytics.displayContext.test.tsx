import { describe, expect, it } from 'vitest';
import { fakeEnv, fakePosthog, fakeUserAgent, fakeViewport } from '@/test/doubles';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120';

const loadAnalytics = async () => import('./analytics');

const sendOne = async (posthog: ReturnType<typeof fakePosthog>) => {
  const { initAnalytics } = await loadAnalytics();
  await initAnalytics();
  return posthog.beforeSend({ uuid: 'id', event: 'write_started', properties: { board: 'book' } })
    .properties;
};

describe('모든 이벤트에 붙는 표시 모드 속성', () => {
  fakeEnv({ PROD: true, VITE_POSTHOG_KEY: 'phc_test_key' });

  describe('홈 화면에 설치한 iOS 앱이면', () => {
    fakeUserAgent({ userAgent: IPHONE });
    fakeViewport({ width: 390, height: 844 });
    const posthog = fakePosthog();

    it('is_standalone true, platform ios를 붙인다', async () => {
      Object.defineProperty(window.navigator, 'standalone', { configurable: true, value: true });
      const properties = await sendOne(posthog);
      Reflect.deleteProperty(window.navigator, 'standalone');

      expect(properties).toEqual({ board: 'book', is_standalone: true, platform: 'ios' });
    });
  });

  describe('Android 브라우저 탭이면', () => {
    fakeUserAgent({ userAgent: ANDROID });
    fakeViewport({ width: 412, height: 915 });
    const posthog = fakePosthog();

    it('is_standalone false, platform android를 붙인다', async () => {
      expect(await sendOne(posthog)).toEqual({
        board: 'book',
        is_standalone: false,
        platform: 'android',
      });
    });
  });

  describe('display-mode가 standalone인 Android 설치 앱이면', () => {
    fakeUserAgent({ userAgent: ANDROID });
    fakeViewport({ width: 412, height: 915, displayMode: 'standalone' });
    const posthog = fakePosthog();

    it('is_standalone true를 붙인다', async () => {
      expect(await sendOne(posthog)).toMatchObject({ is_standalone: true, platform: 'android' });
    });
  });

  describe('display-mode가 browser이면', () => {
    fakeUserAgent({ userAgent: ANDROID });
    fakeViewport({ width: 412, height: 915, displayMode: 'browser' });
    const posthog = fakePosthog();

    it('is_standalone false를 붙인다', async () => {
      expect(await sendOne(posthog)).toMatchObject({ is_standalone: false });
    });
  });

  describe('matchMedia가 없는 환경이면', () => {
    fakeViewport({ matchMedia: 'unsupported' });
    const posthog = fakePosthog();

    it('던지지 않고 기본값으로 붙인다', async () => {
      expect(await sendOne(posthog)).toMatchObject({ is_standalone: false });
    });
  });
  describe('이벤트마다 표시 모드를 다시 읽는다', () => {
    fakeUserAgent({ userAgent: ANDROID });
    fakeViewport({ width: 412, height: 915, displayMode: 'browser' });
    const posthog = fakePosthog();

    it('첫 이벤트 뒤 standalone으로 바뀌면 두 번째 이벤트만 true다', async () => {
      const { initAnalytics } = await loadAnalytics();
      await initAnalytics();
      const event = { uuid: 'id', event: 'write_started', properties: {} };

      const first = posthog.beforeSend(event).properties;
      globalThis.matchMedia = ((query: string) => ({
        matches: query === '(display-mode: standalone)',
      })) as typeof globalThis.matchMedia;
      const second = posthog.beforeSend({ ...event, properties: {} }).properties;

      expect([first.is_standalone, second.is_standalone]).toEqual([false, true]);
    });
  });

  describe('호출처가 같은 이름의 속성을 넘기면', () => {
    fakeUserAgent({ userAgent: WINDOWS });
    fakeViewport({ width: 1280, height: 800 });
    const posthog = fakePosthog();

    it('판별값이 우선한다', async () => {
      const { initAnalytics } = await loadAnalytics();
      await initAnalytics();

      const result = posthog.beforeSend({
        uuid: 'id',
        event: 'write_started',
        properties: { platform: 'custom', is_standalone: 'x' },
      });

      expect(result.properties).toEqual({ platform: 'desktop', is_standalone: false });
    });
  });

  describe('matchMedia가 던지면', () => {
    fakeUserAgent({ userAgent: WINDOWS });
    fakeViewport({ width: 1280, height: 800 });
    const posthog = fakePosthog();

    it('던지지 않고 is_standalone false를 붙인다', async () => {
      const { initAnalytics } = await loadAnalytics();
      await initAnalytics();
      globalThis.matchMedia = (() => {
        throw new Error('matchMedia 실패');
      }) as typeof globalThis.matchMedia;

      const send = () =>
        posthog.beforeSend({ uuid: 'id', event: 'write_started', properties: { board: 'book' } });

      expect(send).not.toThrow();
      expect(send().properties).toEqual({
        board: 'book',
        is_standalone: false,
        platform: 'desktop',
      });
    });
  });

  describe('iOS Safari 탭이면(navigator.standalone이 false)', () => {
    fakeUserAgent({ userAgent: IPHONE });
    fakeViewport({ width: 390, height: 844 });
    const posthog = fakePosthog();

    it('is_standalone false를 붙인다', async () => {
      Object.defineProperty(window.navigator, 'standalone', { configurable: true, value: false });
      const properties = await sendOne(posthog);
      Reflect.deleteProperty(window.navigator, 'standalone');

      expect(properties).toEqual({ board: 'book', is_standalone: false, platform: 'ios' });
    });
  });
});
