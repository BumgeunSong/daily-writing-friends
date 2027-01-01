import { match } from 'css-mediaquery';
import { vi } from 'vitest';
import { defineFake } from './defineFake';

const noop = (): void => undefined;

export interface Viewport {
  readonly width: number;
  readonly height?: number;
  readonly colorScheme?: 'light' | 'dark';
  readonly displayMode?: 'browser' | 'standalone';
}

export interface UnsupportedMatchMedia {
  readonly matchMedia: 'unsupported';
}

/**
 * 화면 상태(너비, 높이, 색상 모드)를 선언한다. `matchMedia` 쿼리는 이 상태로 CSS 규칙대로 평가한다.
 * 쿼리 문자열이 바뀌어도 화면 상태가 같으면 결과가 같다. 선언하지 않은 값을 묻는 쿼리는 일치하지 않는다.
 * `matchMedia`가 없는 오래된 환경은 `{ matchMedia: 'unsupported' }`로 선언한다.
 */
export function fakeViewport(viewport: Viewport | UnsupportedMatchMedia): void {
  defineFake<void>({
    install: () => {
      if ('matchMedia' in viewport) {
        vi.stubGlobal('matchMedia', undefined);
        return;
      }
      const { width, height, colorScheme, displayMode } = viewport;
      const values = {
        type: 'screen',
        width: `${width}px`,
        ...(height === undefined ? {} : { height: `${height}px` }),
        ...(colorScheme === undefined ? {} : { 'prefers-color-scheme': colorScheme }),
        ...(displayMode === undefined ? {} : { 'display-mode': displayMode }),
      };
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: match(query, values),
        media: query,
        addEventListener: noop,
        removeEventListener: noop,
        addListener: noop,
        removeListener: noop,
      }));
    },
    teardown: () => vi.unstubAllGlobals(),
  });
}
