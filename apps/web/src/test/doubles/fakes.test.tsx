import { render, screen } from '@testing-library/react';
import { toast } from 'sonner';
import { Toaster } from '@/shared/ui/sonner';
import { describe, expect, it } from 'vitest';
import {
  fakeClock,
  fakeConsole,
  fakeIntersectionObserver,
  fakeRandom,
  fakeResizeObserver,
  fakeStorage,
  fakeViewport,
  respondOnlyTo,
} from '.';

describe('respondOnlyTo', () => {
  const sink: string[] = [];
  const lookup = respondOnlyTo('테스트', { a: 1 }, sink);

  it('등록되지 않은 입력은 던진다', () => {
    expect(() => lookup('b')).toThrow('등록되지 않은 입력: b');
  });

  it('던진 에러를 삼켜도 미등록 입력은 기록으로 남는다', () => {
    expect(() => lookup('c')).toThrow();
    expect(sink.some((message) => message.includes('c'))).toBe(true);
  });

  it('프로토타입 속성도 등록되지 않은 입력이다', () => {
    expect(() => lookup('toString')).toThrow('등록되지 않은 입력');
  });
});

describe('fakeClock', () => {
  const clock = fakeClock({ now: '2026-01-01T00:00:00Z' });

  it('타이머는 advance로만 실행된다', () => {
    let fired = false;
    setTimeout(() => {
      fired = true;
    }, 1000);
    expect(fired).toBe(false);
    clock.advance(1000);
    expect(fired).toBe(true);
  });

  it('jumpTo는 시각만 옮기고 예약된 타이머는 실행하지 않는다', () => {
    let fired = false;
    setTimeout(() => {
      fired = true;
    }, 1000);
    clock.jumpTo('2026-03-01T09:00:00Z');
    expect(clock.now().toISOString()).toBe('2026-03-01T09:00:00.000Z');
    expect(fired).toBe(false);
  });
});

describe('fakeIntersectionObserver', () => {
  const observer = fakeIntersectionObserver();

  it('관찰 중인 대상의 들어오고 나감을 구동한다', () => {
    const target = document.createElement('div');
    const states: boolean[] = [];
    new IntersectionObserver((entries) => {
      states.push(entries[0].isIntersecting);
    }).observe(target);
    observer.enter(target);
    observer.leave(target);
    expect(states).toEqual([true, false]);
  });

  it('한 observer의 disconnect가 다른 observer의 대상을 지우지 않는다', () => {
    const target = document.createElement('div');
    let seen = false;
    new IntersectionObserver(() => {
      seen = true;
    }).observe(target);
    const other = new IntersectionObserver(() => undefined);
    other.observe(document.createElement('div'));
    other.disconnect();
    observer.enter(target);
    expect(seen).toBe(true);
  });
});

describe('fakeIntersectionObserver 전체 구동', () => {
  const observer = fakeIntersectionObserver();

  it('관찰 중인 모든 대상의 들어오고 나감을 한꺼번에 구동한다', () => {
    const states: boolean[] = [];
    const watcher = new IntersectionObserver((entries) => {
      states.push(entries[0].isIntersecting);
    });
    watcher.observe(document.createElement('div'));
    watcher.observe(document.createElement('div'));
    observer.enterAll();
    observer.leaveAll();
    expect(states).toEqual([true, true, false, false]);
  });

  it('관찰 중인 대상이 없으면 던진다', () => {
    expect(() => observer.enterAll()).toThrow();
  });
});

describe('fakeResizeObserver', () => {
  const observer = fakeResizeObserver();

  it('관찰하지 않는 대상은 던진다', () => {
    expect(() => observer.resize(document.createElement('div'), { width: 1, height: 1 })).toThrow();
  });
});

describe('fakeRandom', () => {
  const random = fakeRandom({ value: 0.25 });

  it('선언한 값을 돌려주고 returns로 바꾼다', () => {
    expect(Math.random()).toBe(0.25);
    random.returns(0.75);
    expect(Math.random()).toBe(0.75);
  });

  it('앞 테스트에서 바꾼 값은 다음 테스트에 새지 않는다', () => {
    expect(Math.random()).toBe(0.25);
  });
});

describe('fakeRandom 선언 밖', () => {
  it('선언한 describe가 끝나면 실제 난수로 돌아온다', () => {
    const draws = new Set(Array.from({ length: 20 }, () => Math.random()));
    expect(draws.size).toBeGreaterThan(1);
  });
});

describe('fakeConsole', () => {
  const warning = fakeConsole({ silence: 'warn' });

  it('침묵시킨 수준의 출력이 있으면 출력 여부가 참이다', () => {
    console.warn('경고');
    expect(warning.emitted()).toBe(true);
  });

  it('앞 테스트의 출력 여부는 다음 테스트에 새지 않는다', () => {
    expect(warning.emitted()).toBe(false);
  });
});

describe('Toaster', () => {
  it('토스트가 화면에 나타난다', async () => {
    render(<Toaster />);
    toast('저장했다');
    expect(await screen.findByText('저장했다')).toBeInTheDocument();
  });

  it('앞 테스트의 토스트는 setupTest가 정리한다', () => {
    render(<Toaster />);
    expect(screen.queryByText('저장했다')).not.toBeInTheDocument();
  });
});

describe('fakeViewport', () => {
  fakeViewport({ width: 390, colorScheme: 'dark' });

  it('색상 모드를 평가한다', () => {
    expect(window.matchMedia('(prefers-color-scheme: dark)').matches).toBe(true);
    expect(window.matchMedia('(prefers-color-scheme: light)').matches).toBe(false);
  });
});

describe('fakeStorage', () => {
  fakeStorage({ get: 'throw', set: 'throw', remove: 'throw' });

  it('선언한 연산만큼 저장소가 던진다', () => {
    expect(() => window.localStorage.getItem('k')).toThrow('storage get failed');
    expect(() => window.localStorage.setItem('k', 'v')).toThrow('storage set failed');
    expect(() => window.localStorage.removeItem('k')).toThrow('storage remove failed');
    expect(() => window.sessionStorage.getItem('k')).toThrow('storage get failed');
  });
});

describe('fakeStorage clear', () => {
  fakeStorage({ clear: 'throw' });

  it('선언하면 clear가 던진다', () => {
    expect(() => window.localStorage.clear()).toThrow('storage clear failed');
  });
});

describe('fakeViewport matchMedia 미지원', () => {
  fakeViewport({ matchMedia: 'unsupported' });

  it('matchMedia가 없다', () => {
    expect(window.matchMedia).toBeUndefined();
  });
});
