import type { CaptureResult, PostHogConfig, Properties } from 'posthog-js';
import { vi } from 'vitest';
import { defineFake } from './defineFake';

export interface PosthogInitialization {
  readonly key: string;
  readonly config: Partial<PostHogConfig>;
}

export interface SentEvent {
  readonly event: string;
  readonly properties: Properties | undefined;
}

export interface FakePosthog {
  /** init에 넘긴 key와 설정. 초기화 전에는 undefined다. */
  readonly initialization: PosthogInitialization | undefined;
  /** init이 불린 횟수. 초기화가 한 번만 일어났는지 확인한다. */
  readonly initializationCount: number;
  /** capture가 실제로 받은 이벤트. */
  readonly sentEvents: readonly SentEvent[];
  /** init 설정의 before_send를 SDK처럼 실행한다. 설정에 없으면 던진다. */
  readonly beforeSend: (event: CaptureResult) => CaptureResult;
}

export interface FakePosthogScenario {
  /** capture를 호출했을 때 SDK가 던지는 실패를 선언한다. */
  readonly capture?: 'send' | 'throw';
}

interface PosthogState {
  initialization: PosthogInitialization | undefined;
  initializationCount: number;
  sentEvents: SentEvent[];
  capture: 'send' | 'throw';
}

interface PosthogDouble {
  readonly state: { current: PosthogState | undefined };
  readonly client: {
    init: (key: string, config?: Partial<PostHogConfig>) => void;
    capture: (event: string, properties?: Properties | null) => void;
  };
}

const double = vi.hoisted((): PosthogDouble => {
  const state: { current: PosthogState | undefined } = { current: undefined };
  const requireState = (): PosthogState => {
    if (!state.current) throw new Error('fakePosthog는 테스트 안에서만 쓸 수 있다.');
    return state.current;
  };
  return {
    state,
    client: {
      init: (key, config) => {
        const current = requireState();
        current.initializationCount += 1;
        current.initialization = { key, config: config ?? {} };
      },
      capture: (event, properties) => {
        const current = requireState();
        if (current.capture === 'throw') throw new Error('PostHog capture 실패');
        current.sentEvents.push({ event, properties: properties ?? undefined });
      },
    },
  };
});

vi.mock('posthog-js', () => ({ default: double.client }));

const runBeforeSend = (
  initialization: PosthogInitialization | undefined,
  event: CaptureResult,
): CaptureResult => {
  const beforeSend = initialization?.config.before_send;
  if (typeof beforeSend !== 'function') {
    throw new Error('fakePosthog: init 설정에 before_send가 없다.');
  }
  const result = beforeSend(event);
  if (!result) throw new Error('fakePosthog: before_send가 이벤트를 버렸다.');
  return result;
};

/**
 * posthog-js 모듈을 대신한다. 모듈을 불러오는 코드의 상태까지 테스트마다 새로 시작하도록
 * 모듈 레지스트리도 함께 비운다. SDK가 받은 초기화 설정과 전송 이벤트만 관찰한다.
 */
export function fakePosthog(scenario: FakePosthogScenario = {}): FakePosthog {
  const capture = scenario.capture ?? 'send';
  return defineFake<FakePosthog>({
    install: () => {
      const state: PosthogState = {
        initialization: undefined,
        initializationCount: 0,
        sentEvents: [],
        capture,
      };
      vi.resetModules();
      double.state.current = state;
      return {
        get initialization() {
          return state.initialization;
        },
        get initializationCount() {
          return state.initializationCount;
        },
        get sentEvents() {
          return state.sentEvents;
        },
        beforeSend: (event) => runBeforeSend(state.initialization, event),
      };
    },
    teardown: () => {
      double.state.current = undefined;
      vi.resetModules();
    },
  });
}
