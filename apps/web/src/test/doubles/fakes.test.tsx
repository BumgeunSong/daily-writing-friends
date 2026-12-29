import { render, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { Toaster } from '@/shared/ui/sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fakeClock,
  fakeConsole,
  fakeEnv,
  fakeImageLoader,
  fakeIntersectionObserver,
  fakeRandom,
  fakeResizeObserver,
  fakeScrollIntoView,
  fakeStorage,
  fakeUserAgent,
  fakeViewport,
  fakeWindowScroll,
  respondOnlyTo,
} from '.';

describe('respondOnlyTo', () => {
  const sink: string[] = [];
  const lookup = respondOnlyTo('테스트', { a: 1 }, sink);

  it('등록된 입력에는 답한다', () => {
    expect(lookup('a')).toBe(1);
  });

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

  it('시작 시각에서 멈춰 있다가 advance만큼 흐른다', () => {
    expect(clock.now().toISOString()).toBe('2026-01-01T00:00:00.000Z');
    clock.advance(1500);
    expect(clock.now().toISOString()).toBe('2026-01-01T00:00:01.500Z');
  });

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

describe('fakeClock Date만 고정', () => {
  fakeClock({ now: '2026-01-01T00:00:00Z', only: 'Date' });

  it('시각은 고정되고 타이머는 실제로 흐른다', async () => {
    let fired = false;
    setTimeout(() => {
      fired = true;
    }, 5);
    await waitFor(() => expect(fired).toBe(true));
    expect(new Date().toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });
});

describe('fakeEnv', () => {
  fakeEnv({ DEV: false });

  it('환경 값을 바꾼다', () => {
    expect(import.meta.env.DEV).toBe(false);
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

describe('fakeStorage 키 지정', () => {
  fakeStorage({ set: 'throw', keys: ['failing'] });

  it('지정한 키만 실패하고 다른 키는 저장된다', () => {
    expect(() => window.localStorage.setItem('failing', 'v')).toThrow('storage set failed');
    window.localStorage.setItem('ok', 'v');
    expect(window.localStorage.getItem('ok')).toBe('v');
    window.localStorage.removeItem('ok');
  });
});

describe('fakeUserAgent', () => {
  fakeUserAgent({ userAgent: 'Mozilla/5.0 KAKAOTALK 10.0' });

  it('선언한 user agent를 읽는다', () => {
    expect(window.navigator.userAgent).toBe('Mozilla/5.0 KAKAOTALK 10.0');
  });
});

describe('fakeViewport', () => {
  fakeViewport({ width: 390, colorScheme: 'dark' });

  it('쿼리를 화면 상태로 실제 평가한다', () => {
    expect(window.matchMedia('(max-width: 640px)').matches).toBe(true);
    expect(window.matchMedia('(max-width: 360px)').matches).toBe(false);
    expect(window.matchMedia('(min-width: 768px)').matches).toBe(false);
  });

  it('쿼리 문자열이 달라도 같은 화면 상태면 같은 결과를 낸다', () => {
    expect(window.matchMedia('screen and (max-width: 768px)').matches).toBe(true);
  });

  it('색상 모드를 평가한다', () => {
    expect(window.matchMedia('(prefers-color-scheme: dark)').matches).toBe(true);
    expect(window.matchMedia('(prefers-color-scheme: light)').matches).toBe(false);
  });

  it('선언하지 않은 값을 묻는 쿼리는 일치하지 않는다', () => {
    expect(window.matchMedia('(min-height: 100px)').matches).toBe(false);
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

  it('관찰하지 않는 대상은 던진다', () => {
    expect(() => observer.enter(document.createElement('div'))).toThrow();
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

describe('fakeScrollIntoView', () => {
  const scroll = fakeScrollIntoView();

  it('스크롤 요청이 없으면 요청이 없다', () => {
    expect(scroll.requested()).toBeUndefined();
  });

  it('요청받은 요소와 옵션을 관찰한다', () => {
    const target = document.createElement('div');
    target.scrollIntoView({ block: 'center' });
    expect(scroll.requested()).toEqual({ target, options: { block: 'center' } });
  });
});

describe('fakeResizeObserver', () => {
  const observer = fakeResizeObserver();

  it('관찰 중인 대상의 크기 변화를 구동한다', () => {
    const target = document.createElement('div');
    const sizes: number[] = [];
    new ResizeObserver((entries) => {
      sizes.push(entries[0].contentRect.width);
    }).observe(target);
    observer.resize(target, { width: 320, height: 40 });
    observer.resize(target, { width: 480, height: 40 });
    expect(sizes).toEqual([320, 480]);
  });

  it('관찰하지 않는 대상은 던진다', () => {
    expect(() => observer.resize(document.createElement('div'), { width: 1, height: 1 })).toThrow();
  });

  it('disconnect한 observer는 더 이상 구동하지 않는다', () => {
    const target = document.createElement('div');
    let seen = false;
    const resizeObserver = new ResizeObserver(() => {
      seen = true;
    });
    resizeObserver.observe(target);
    resizeObserver.disconnect();
    expect(() => observer.resize(target, { width: 1, height: 1 })).toThrow();
    expect(seen).toBe(false);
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

describe('fakeWindowScroll', () => {
  const scroll = fakeWindowScroll();

  it('스크롤 요청이 없으면 위치가 없다', () => {
    expect(scroll.requested()).toBeUndefined();
  });

  it('옵션 객체와 좌표 쌍 요청의 세로 위치와 동작 방식을 관찰한다', () => {
    window.scrollTo({ top: 240, behavior: 'instant' });
    expect(scroll.requested()).toEqual({ top: 240, behavior: 'instant' });
    window.scrollTo(0, 80);
    expect(scroll.requested()).toEqual({ top: 80 });
  });
});

describe('fakeConsole', () => {
  const warning = fakeConsole({ silence: 'warn' });

  it('출력이 없으면 출력 여부가 거짓이다', () => {
    expect(warning.emitted()).toBe(false);
  });

  it('침묵시킨 수준의 출력이 있으면 출력 여부가 참이다', () => {
    console.warn('경고');
    expect(warning.emitted()).toBe(true);
  });

  it('앞 테스트의 출력 여부는 다음 테스트에 새지 않는다', () => {
    expect(warning.emitted()).toBe(false);
  });
});

describe('fakeImageLoader', () => {
  fakeImageLoader({ width: 640, height: 480 });

  it('불러온 이미지는 선언한 크기를 갖는다', async () => {
    const image = new Image();
    const loaded = new Promise<void>((resolve) => {
      image.onload = () => resolve();
    });
    image.src = 'blob:test';
    await loaded;
    expect([image.width, image.height]).toEqual([640, 480]);
  });

  it('createImageBitmap이 없는 브라우저를 대신한다', () => {
    expect(window.createImageBitmap).toBeUndefined();
  });
});

describe('fakeImageLoader가 덮는 createImageBitmap', () => {
  beforeEach(() => {
    vi.stubGlobal('createImageBitmap', () => Promise.resolve({}));
  });
  fakeImageLoader({ width: 1, height: 1 });

  it('이미 있던 createImageBitmap도 없는 브라우저로 만든다', () => {
    expect(window.createImageBitmap).toBeUndefined();
  });
});

describe('fakeImageLoader 읽기 실패', () => {
  fakeImageLoader({ width: 1, height: 1, fileReader: 'error' });

  it('FileReader가 읽기 실패를 알린다', async () => {
    const reader = new FileReader();
    const failed = new Promise<void>((resolve) => {
      reader.onerror = () => resolve();
    });
    reader.readAsDataURL(new Blob(['x']));
    await expect(failed).resolves.toBeUndefined();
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
