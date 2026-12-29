import '@testing-library/jest-dom';
import * as matchers from '@testing-library/jest-dom/matchers';
import { toast } from 'sonner';
import { afterEach, expect, vi } from 'vitest';

// Sentry 글로벌 mock — AuthProvider가 setSentryUser를 호출하므로 모든 컴포넌트 테스트에서 필요
vi.mock('@sentry/react', () => ({
  init: vi.fn(),
  setUser: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  withScope: vi.fn((cb: (scope: Record<string, unknown>) => void) => cb({ setContext: vi.fn(), setFingerprint: vi.fn() })),
  addBreadcrumb: vi.fn(),
  startSpan: vi.fn((_ctx: unknown, cb: () => unknown) => cb()),
  wrapCreateBrowserRouterV7: vi.fn((createRouter: unknown) => createRouter),
  reactRouterV7BrowserTracingIntegration: vi.fn(),
}));

// React Testing Library의 DOM 매처 확장
expect.extend(matchers);

// 커스텀 매처 추가
expect.extend({
  toBeEmptyElement(received) {
    const pass = received && received.childNodes.length === 0;
    if (pass) {
      return {
        message: () => `expected ${received} not to be an empty element`,
        pass: true,
      };
    } else {
      return {
        message: () => `expected ${received} to be an empty element`,
        pass: false,
      };
    }
  },
});

if (typeof window !== 'undefined') {
  // jsdom에는 없는 관찰자의 기본값이다. new로 만들어지므로 화살표 함수가 아니라 클래스여야 한다.
  const noop = (): void => undefined;
  class NoopResizeObserver {
    observe = noop;
    unobserve = noop;
    disconnect = noop;
  }
  global.ResizeObserver = NoopResizeObserver;

  // 모바일 환경 테스트를 위한 matchMedia 모킹
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });

  class NoopIntersectionObserver {
    readonly root = null;
    readonly rootMargin = '';
    readonly thresholds: readonly number[] = [];
    observe = noop;
    unobserve = noop;
    disconnect = noop;
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }
  global.IntersectionObserver = NoopIntersectionObserver;

  afterEach(() => {
    toast.dismiss();
  });
}
