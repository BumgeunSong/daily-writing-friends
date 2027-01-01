import { describe, expect, it } from 'vitest';
import { fakeEnv, fakePosthog, fakeUserAgent, fakeViewport } from '@/test/doubles';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15';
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
});
