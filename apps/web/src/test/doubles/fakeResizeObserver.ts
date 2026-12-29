import { vi } from 'vitest';
import { defineFake } from './defineFake';

export interface FakeResizeObserver {
  /** 관찰 중인 대상의 크기가 바뀐다. */
  resize: (target: Element, size: { readonly width: number; readonly height: number }) => void;
}

/** jsdom에는 레이아웃이 없어 ResizeObserver가 없다. 대상 단위로 크기 변화를 구동한다. */
export function fakeResizeObserver(): FakeResizeObserver {
  const observers = new Set<Observer>();

  class Observer implements ResizeObserver {
    readonly targets = new Set<Element>();
    constructor(private readonly callback: ResizeObserverCallback) {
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
    notify(target: Element, { width, height }: { width: number; height: number }): void {
      const entry = {
        target,
        contentRect: { width, height, x: 0, y: 0, top: 0, left: 0, right: width, bottom: height },
      } as ResizeObserverEntry;
      this.callback([entry], this);
    }
  }

  return defineFake<FakeResizeObserver>({
    install: () => {
      vi.stubGlobal('ResizeObserver', Observer);
      return {
        resize: (target, size) => {
          const watching = [...observers].filter((observer) => observer.targets.has(target));
          if (watching.length === 0) throw new Error('ResizeObserver가 관찰하지 않는 대상이다.');
          for (const observer of watching) observer.notify(target, size);
        },
      };
    },
    teardown: () => {
      observers.clear();
      vi.unstubAllGlobals();
    },
  });
}
