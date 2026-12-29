import { vi } from 'vitest';
import { defineFake } from './defineFake';

export interface FakeRandom {
  /** 다음부터 `Math.random()`이 돌려줄 값을 바꾼다. */
  returns: (value: number) => void;
}

/** 무작위 값을 선언한 값으로 고정한다. 범위는 0 이상 1 미만이다. */
export function fakeRandom({ value }: { readonly value: number }): FakeRandom {
  let spy: { mockReturnValue: (next: number) => unknown; mockRestore: () => void } | undefined;
  return defineFake<FakeRandom>({
    install: () => {
      const installed = vi.spyOn(Math, 'random').mockReturnValue(value);
      spy = installed;
      return { returns: (next) => installed.mockReturnValue(next) };
    },
    teardown: () => {
      spy?.mockRestore();
      spy = undefined;
    },
  });
}
