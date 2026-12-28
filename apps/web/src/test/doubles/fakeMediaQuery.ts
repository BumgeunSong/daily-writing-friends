import { vi } from 'vitest';
import { defineFake, respondOnlyTo } from './defineFake';

const noop = (): void => undefined;

/** 등록된 미디어 쿼리에만 답한다. 등록되지 않은 쿼리는 던진다. */
export function fakeMediaQuery(responses: Readonly<Record<string, boolean>>): void {
  defineFake<void>({
    install: () => {
      const matches = respondOnlyTo('matchMedia', responses);
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: matches(query),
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
