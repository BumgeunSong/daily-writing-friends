import { vi } from 'vitest';
import { defineFake } from './defineFake';

const noop = (): void => undefined;

class FakeResizeObserverImpl {
  observe = noop;
  unobserve = noop;
  disconnect = noop;
}

/** 레이아웃이 없는 jsdom에서 ResizeObserver가 없어 터지는 것만 막는다. 크기 변화는 구동하지 않는다. */
export function fakeResizeObserver(): void {
  defineFake<void>({
    install: () => {
      vi.stubGlobal('ResizeObserver', FakeResizeObserverImpl);
    },
    teardown: () => vi.unstubAllGlobals(),
  });
}
