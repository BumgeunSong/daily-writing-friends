import { vi } from 'vitest';
import { installDouble, registeredLookup } from './installDouble';

export interface BrowserFakesConfig {
  /** 등록된 미디어 쿼리에만 답한다. 등록되지 않은 쿼리는 던진다. */
  readonly matchMedia?: Readonly<Record<string, boolean>>;
  /** 디코드 결과로 돌려줄 이미지 크기. 주면 createImageBitmap이 설치된다. */
  readonly imageSize?: { readonly width: number; readonly height: number };
}

export interface BrowserFakes {
  /** IntersectionObserver가 관찰 중인 대상의 교차 상태를 바꾼다. */
  intersect: (target: Element, isIntersecting: boolean) => void;
}

const noop = (): void => undefined;

class FakeResizeObserver {
  observe = noop;
  unobserve = noop;
  disconnect = noop;
}

/** jsdom에 없는 브라우저 API를 설치한다. 켜지 않은 API는 설치하지 않아 쓰면 바로 드러난다. */
export function installBrowserFakes(config: BrowserFakesConfig = {}): BrowserFakes {
  const observers = new Set<FakeIntersectionObserver>();

  class FakeIntersectionObserver {
    readonly targets = new Set<Element>();
    constructor(private readonly callback: IntersectionObserverCallback) {
      observers.add(this);
    }
    observe(target: Element): void {
      this.targets.add(target);
    }
    unobserve(target: Element): void {
      this.targets.delete(target);
    }
    disconnect(): void {
      this.targets.clear();
    }
    notify(target: Element, isIntersecting: boolean): void {
      const entry = {
        target,
        isIntersecting,
        intersectionRatio: isIntersecting ? 1 : 0,
        boundingClientRect: target.getBoundingClientRect(),
      } as IntersectionObserverEntry;
      this.callback([entry], this as unknown as IntersectionObserver);
    }
  }

  return installDouble<BrowserFakes>({
    install: () => {
      vi.stubGlobal('ResizeObserver', FakeResizeObserver);
      vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
      if (config.matchMedia) {
        const matches = registeredLookup('matchMedia', config.matchMedia);
        vi.stubGlobal('matchMedia', (query: string) => ({
          matches: matches(query),
          media: query,
          addEventListener: noop,
          removeEventListener: noop,
          addListener: noop,
          removeListener: noop,
        }));
      }
      const { imageSize } = config;
      if (imageSize) {
        vi.stubGlobal('createImageBitmap', () => Promise.resolve({ ...imageSize, close: noop }));
      }
      return {
        intersect: (target, isIntersecting) => {
          const watching = [...observers].filter((observer) => observer.targets.has(target));
          if (watching.length === 0) throw new Error('IntersectionObserver가 관찰하지 않는 대상이다.');
          for (const observer of watching) observer.notify(target, isIntersecting);
        },
      };
    },
    teardown: () => {
      observers.clear();
      vi.unstubAllGlobals();
    },
  });
}
