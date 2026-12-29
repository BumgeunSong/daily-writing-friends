import { vi } from 'vitest';
import { defineFake } from './defineFake';

export interface FakeClock {
  /** 시계를 앞으로 보내 예약된 타이머를 실행한다. */
  advance: (ms: number) => void;
  /** 시각을 바로 옮긴다. 예약된 타이머는 실행하지 않는다. */
  jumpTo: (time: Date | string) => void;
  now: () => Date;
}

interface FakeClockScenario {
  readonly now: Date | string;
  /** 'Date'를 주면 Date만 고정하고 setTimeout 같은 타이머는 실제로 흐른다. 실제 비동기 대기와 함께 쓰는 화면 테스트용이다. */
  readonly only?: 'Date';
}

/** 시작 시각은 필수다. 실제 시계에 기대는 테스트는 실행 시점마다 결과가 달라진다. */
export function fakeClock({ now, only }: FakeClockScenario): FakeClock {
  return defineFake<FakeClock>({
    install: () => {
      vi.useFakeTimers(only ? { toFake: [only] } : undefined);
      vi.setSystemTime(new Date(now));
      return {
        advance: (ms) => vi.advanceTimersByTime(ms),
        jumpTo: (time) => vi.setSystemTime(new Date(time)),
        now: () => new Date(),
      };
    },
    teardown: () => vi.useRealTimers(),
  });
}
