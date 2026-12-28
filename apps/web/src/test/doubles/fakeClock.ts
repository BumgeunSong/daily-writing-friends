import { vi } from 'vitest';
import { defineFake } from './defineFake';

export interface FakeClock {
  /** 시계를 앞으로 보내 예약된 타이머를 실행한다. */
  advance: (ms: number) => void;
  now: () => Date;
}

/** 시작 시각은 필수다. 실제 시계에 기대는 테스트는 실행 시점마다 결과가 달라진다. */
export function fakeClock({ now }: { readonly now: Date | string }): FakeClock {
  return defineFake<FakeClock>({
    install: () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(now));
      return {
        advance: (ms) => vi.advanceTimersByTime(ms),
        now: () => new Date(),
      };
    },
    teardown: () => vi.useRealTimers(),
  });
}
