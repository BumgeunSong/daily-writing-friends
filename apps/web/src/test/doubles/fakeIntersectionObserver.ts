import { vi } from 'vitest';
import { defineFake } from './defineFake';

export interface FakeIntersectionObserver {
  /** 관찰 중인 대상이 화면에 들어온다. */
  enter: (target: Element) => void;
  /** 관찰 중인 대상이 화면에서 나간다. */
  leave: (target: Element) => void;
  /** 관찰 중인 모든 대상이 화면에 들어온다. 대상 요소를 화면에서 집을 수 없을 때 쓴다. */
  enterAll: () => void;
  /** 관찰 중인 모든 대상이 화면에서 나간다. */
  leaveAll: () => void;
}

/** 대상 단위로 들어오고 나감을 구동한다. observer 인스턴스는 서로 격리된다. */
export function fakeIntersectionObserver(): FakeIntersectionObserver {
  const observers = new Set<Observer>();

  class Observer {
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

  const drive = (target: Element, isIntersecting: boolean): void => {
    const watching = [...observers].filter((observer) => observer.targets.has(target));
    if (watching.length === 0) throw new Error('IntersectionObserver가 관찰하지 않는 대상이다.');
    for (const observer of watching) observer.notify(target, isIntersecting);
  };

  const driveAll = (isIntersecting: boolean): void => {
    const targets = new Set([...observers].flatMap((observer) => [...observer.targets]));
    if (targets.size === 0) throw new Error('IntersectionObserver가 관찰하는 대상이 없다.');
    for (const target of targets) drive(target, isIntersecting);
  };

  return defineFake<FakeIntersectionObserver>({
    install: () => {
      vi.stubGlobal('IntersectionObserver', Observer);
      return {
        enter: (target) => drive(target, true),
        leave: (target) => drive(target, false),
        enterAll: () => driveAll(true),
        leaveAll: () => driveAll(false),
      };
    },
    teardown: () => {
      observers.clear();
      vi.unstubAllGlobals();
    },
  });
}
