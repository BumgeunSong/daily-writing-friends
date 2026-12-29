import { vi } from 'vitest';
import { defineFake } from './defineFake';

export interface FakeWindowScroll {
  /** 가장 최근에 요청된 세로 위치. 스크롤 요청이 없었으면 `undefined`다. */
  requestedTop: () => number | undefined;
}

/** jsdom은 스크롤을 하지 않는다. 화면이 요청한 스크롤 위치를 값으로 관찰한다. */
export function fakeWindowScroll(): FakeWindowScroll {
  let spy: { mockRestore: () => void } | undefined;
  return defineFake<FakeWindowScroll>({
    install: () => {
      let top: number | undefined;
      spy = vi.spyOn(window, 'scrollTo').mockImplementation(((
        first?: ScrollToOptions | number,
        second?: number,
      ) => {
        top = typeof first === 'object' ? first.top : second;
      }) as typeof window.scrollTo);
      return { requestedTop: () => top };
    },
    teardown: () => {
      spy?.mockRestore();
      spy = undefined;
    },
  });
}
