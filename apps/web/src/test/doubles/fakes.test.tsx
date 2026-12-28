import { screen } from '@testing-library/react';
import { toast } from 'sonner';
import { describe, expect, it } from 'vitest';
import { fakeClock, fakeEnv, fakeIntersectionObserver, fakeMediaQuery, fakeToaster, respondOnlyTo } from '.';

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
});


describe('fakeEnv', () => {
  fakeEnv({ DEV: false });

  it('환경 값을 바꾼다', () => {
    expect(import.meta.env.DEV).toBe(false);
  });
});

describe('fakeMediaQuery', () => {
  fakeMediaQuery({ '(max-width: 640px)': true });

  it('등록된 미디어 쿼리에 답한다', () => {
    expect(window.matchMedia('(max-width: 640px)').matches).toBe(true);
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

describe('fakeToaster', () => {
  fakeMediaQuery({ '(prefers-color-scheme: dark)': false });
  fakeToaster();

  it('토스트가 화면에 나타난다', async () => {
    toast('저장했다');
    expect(await screen.findByText('저장했다')).toBeInTheDocument();
  });
});
