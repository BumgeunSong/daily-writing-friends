import { swallowSync } from '@/shared/utils/swallowError';

export type AnalyticsPlatform = 'ios' | 'android' | 'desktop';

export interface DisplayContext {
  readonly is_standalone: boolean;
  readonly platform: AnalyticsPlatform;
}

export interface DisplayContextInput {
  readonly userAgent: string;
  readonly maxTouchPoints: number;
  /** `display-mode: standalone` 미디어 쿼리 결과. */
  readonly matchesStandaloneDisplayMode: boolean;
  /** iOS Safari 전용 `navigator.standalone`. */
  readonly iosNavigatorStandalone: boolean;
}

/**
 * 홈 화면 설치 여부와 OS 구분만 남긴다. 기기 모델, 버전, 식별 가능한 값은 다루지 않는다.
 * iPadOS는 UA가 Macintosh라서 터치 지점이 있으면 iOS로 본다.
 */
export const resolvePlatform = ({
  userAgent,
  maxTouchPoints,
}: Pick<DisplayContextInput, 'userAgent' | 'maxTouchPoints'>): AnalyticsPlatform => {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios';
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return 'ios';
  if (/Android/i.test(userAgent)) return 'android';
  return 'desktop';
};

export const resolveDisplayContext = (input: DisplayContextInput): DisplayContext => ({
  is_standalone: input.matchesStandaloneDisplayMode || input.iosNavigatorStandalone,
  platform: resolvePlatform(input),
});

/**
 * 이벤트를 보내는 순간의 표시 모드를 읽는다. 브라우저 API가 없거나 던져도 기본값(브라우저 탭, desktop)으로 돌아간다.
 */
export const readDisplayContext = (): DisplayContext => {
  if (typeof window === 'undefined') {
    return { is_standalone: false, platform: 'desktop' };
  }
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const matchesStandaloneDisplayMode =
    swallowSync(
      () =>
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches,
      '표시 모드 판별 실패는 분석 속성만 기본값으로 두고 이벤트 전송은 계속한다',
      false,
    ) ?? false;
  return resolveDisplayContext({
    userAgent: nav.userAgent ?? '',
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    matchesStandaloneDisplayMode,
    iosNavigatorStandalone: nav.standalone === true,
  });
};
