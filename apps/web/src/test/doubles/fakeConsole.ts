import { vi } from 'vitest';
import { defineFake } from './defineFake';

export interface FakeConsole {
  /** 침묵시킨 수준으로 출력이 한 번이라도 있었는가. */
  emitted: () => boolean;
}

/** 기대한 경고나 에러 출력을 테스트 로그에서 걷어 낸다. 출력 내용이 아니라 출력 여부만 관찰한다. */
export function fakeConsole({ silence }: { readonly silence: 'warn' | 'error' }): FakeConsole {
  let spy: { mockRestore: () => void } | undefined;
  return defineFake<FakeConsole>({
    install: () => {
      let emitted = false;
      spy = vi.spyOn(console, silence).mockImplementation(() => {
        emitted = true;
      });
      return { emitted: () => emitted };
    },
    teardown: () => {
      spy?.mockRestore();
      spy = undefined;
    },
  });
}
