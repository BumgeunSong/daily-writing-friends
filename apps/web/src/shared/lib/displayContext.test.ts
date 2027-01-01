import { describe, expect, it } from 'vitest';
import { resolveDisplayContext, resolvePlatform } from './displayContext';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15';
const IPOD = 'Mozilla/5.0 (iPod touch; CPU OS 15_0 like Mac OS X) AppleWebKit/605.1.15';
const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120';

describe('resolvePlatform', () => {
  it.each([
    ['iPhone', IPHONE, 5, 'ios'],
    ['iPad UA', IPAD, 5, 'ios'],
    ['iPod UA', IPOD, 1, 'ios'],
    ['iPadOS(Macintosh UA + 터치)', IPAD_AS_MAC, 5, 'ios'],
    ['터치 지점 2개인 Macintosh UA', IPAD_AS_MAC, 2, 'ios'],
    ['터치 지점 1개인 Macintosh UA', MAC, 1, 'desktop'],
    ['Android', ANDROID, 5, 'android'],
    ['터치 없는 Mac', MAC, 0, 'desktop'],
    ['Windows', WINDOWS, 0, 'desktop'],
  ])('%s는 %s', (_name, userAgent, maxTouchPoints, expected) => {
    expect(resolvePlatform({ userAgent, maxTouchPoints })).toBe(expected);
  });
});

describe('resolveDisplayContext', () => {
  const base = { userAgent: WINDOWS, maxTouchPoints: 0 };

  it('브라우저 탭이면 설치 아님', () => {
    const result = resolveDisplayContext({
      ...base,
      matchesStandaloneDisplayMode: false,
      iosNavigatorStandalone: false,
    });
    expect(result.is_standalone).toBe(false);
  });

  it('display-mode: standalone이면 설치', () => {
    const result = resolveDisplayContext({
      ...base,
      matchesStandaloneDisplayMode: true,
      iosNavigatorStandalone: false,
    });
    expect(result.is_standalone).toBe(true);
  });

  it('iOS navigator.standalone만 true여도 설치', () => {
    const result = resolveDisplayContext({
      userAgent: IPHONE,
      maxTouchPoints: 5,
      matchesStandaloneDisplayMode: false,
      iosNavigatorStandalone: true,
    });
    expect(result).toEqual({ is_standalone: true, platform: 'ios' });
  });
});
