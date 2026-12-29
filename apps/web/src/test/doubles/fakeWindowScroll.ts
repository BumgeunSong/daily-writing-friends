import { vi } from 'vitest';
import { defineFake } from './defineFake';

export interface ScrollRequest {
  readonly top?: number;
  readonly behavior?: ScrollBehavior;
}

export interface FakeWindowScroll {
  /** 가장 최근 스크롤 요청의 세로 위치와 동작 방식. 스크롤 요청이 없었으면 `undefined`다. */
  requested: () => ScrollRequest | undefined;
}

/** jsdom은 스크롤을 하지 않는다. 화면이 요청한 스크롤 위치를 값으로 관찰한다. */
export function fakeWindowScroll(): FakeWindowScroll {
  let spy: { mockRestore: () => void } | undefined;
  return defineFake<FakeWindowScroll>({
    install: () => {
      let request: ScrollRequest | undefined;
      spy = vi.spyOn(window, 'scrollTo').mockImplementation(((
        first?: ScrollToOptions | number,
        second?: number,
      ) => {
        request =
          typeof first === 'object' ? { top: first.top, behavior: first.behavior } : { top: second };
      }) as typeof window.scrollTo);
      return { requested: () => request };
    },
    teardown: () => {
      spy?.mockRestore();
      spy = undefined;
    },
  });
}
