import { describe, expect, it } from 'vitest';
import {
  countRecognizedCohortPosts,
  endOfSecond,
  getThirtyPercentRuleProgress,
  toCohortChipState,
} from './cohortPostCount';

// 기수: 2026-12-14(월) 00:00 KST ~ 2027-01-08(금) 23:59:59.999 KST
const cohort = {
  firstDay: new Date('2026-12-14T00:00:00+09:00'),
  lastDay: new Date('2027-01-08T23:59:59.999+09:00'),
};

const at = (kst: string) => new Date(`${kst}+09:00`);

describe('countRecognizedCohortPosts', () => {
  it('글이 없으면 0이다', () => {
    expect(countRecognizedCohortPosts([], cohort)).toBe(0);
  });

  it('서로 다른 날의 글 5개는 5개로 센다', () => {
    const posts = ['12-14', '12-15', '12-16', '12-17', '12-18'].map((d) => at(`2026-${d}T10:00:00`));
    expect(countRecognizedCohortPosts(posts, cohort)).toBe(5);
  });

  it('6개와 7개를 그대로 센다', () => {
    const days = ['14', '15', '16', '17', '18', '21', '22'];
    const posts = days.map((d) => at(`2026-12-${d}T10:00:00`));
    expect(countRecognizedCohortPosts(posts.slice(0, 6), cohort)).toBe(6);
    expect(countRecognizedCohortPosts(posts, cohort)).toBe(7);
  });

  it('하루에 3개를 써도 2개만 인정한다', () => {
    const posts = [
      at('2026-12-14T09:00:00'),
      at('2026-12-14T12:00:00'),
      at('2026-12-14T21:00:00'),
    ];
    expect(countRecognizedCohortPosts(posts, cohort)).toBe(2);
  });

  it('상한은 날짜마다 따로 적용한다', () => {
    const posts = [
      at('2026-12-14T09:00:00'),
      at('2026-12-14T10:00:00'),
      at('2026-12-14T11:00:00'),
      at('2026-12-15T09:00:00'),
    ];
    expect(countRecognizedCohortPosts(posts, cohort)).toBe(3);
  });

  it('주말에 쓴 글도 센다', () => {
    const posts = [at('2026-12-19T10:00:00'), at('2026-12-20T10:00:00')];
    expect(countRecognizedCohortPosts(posts, cohort)).toBe(2);
  });

  it('기수 범위 밖의 글은 세지 않는다', () => {
    const posts = [
      at('2026-12-13T23:59:59.999'),
      at('2026-12-14T00:00:00'),
      at('2027-01-08T23:59:59.999'),
      at('2027-01-09T00:00:00'),
    ];
    expect(countRecognizedCohortPosts(posts, cohort)).toBe(2);
  });

  it('날짜 경계는 KST 기준이다', () => {
    // UTC로는 같은 날(12-14)이지만 KST로는 12-14 23:30과 12-15 00:30이다
    const lateNight = new Date('2026-12-14T14:30:00Z');
    const justAfterMidnight = new Date('2026-12-14T15:30:00Z');
    const sameKstDayAsLate = new Date('2026-12-14T13:00:00Z');
    const thirdOnFirstDay = new Date('2026-12-14T01:00:00Z');
    expect(
      countRecognizedCohortPosts([lateNight, justAfterMidnight, sameKstDayAsLate, thirdOnFirstDay], cohort),
    ).toBe(3);
  });

  it('기수 시작 직전 UTC 날짜는 KST 시작 이후면 센다', () => {
    // 2026-12-13T15:00:00Z === 2026-12-14T00:00:00+09:00
    expect(countRecognizedCohortPosts([new Date('2026-12-13T15:00:00Z')], cohort)).toBe(1);
    expect(countRecognizedCohortPosts([new Date('2026-12-13T14:59:59Z')], cohort)).toBe(0);
  });
});

describe('실제 boards.last_day처럼 밀리초가 없는 끝 경계', () => {
  const realShape = {
    firstDay: new Date('2026-12-06T15:00:00Z'),
    lastDay: new Date('2027-01-08T14:59:59Z'),
  };

  it('마지막 날 마지막 1초(23:59:59.5 KST)에 쓴 글도 센다', () => {
    expect(countRecognizedCohortPosts([new Date('2027-01-08T14:59:59.500Z')], realShape)).toBe(1);
  });

  it('그 다음 초(자정 KST)에 쓴 글은 세지 않는다', () => {
    expect(countRecognizedCohortPosts([new Date('2027-01-08T15:00:00Z')], realShape)).toBe(0);
  });

  it('endOfSecond는 그 초의 .999까지다', () => {
    expect(endOfSecond(new Date('2027-01-08T14:59:59Z'))).toBe(new Date('2027-01-08T14:59:59.999Z').getTime());
  });
});

describe('비공개 글', () => {
  it('공개 여부와 상관없이 세므로 입력 글을 거르지 않는다', () => {
    // posts_feed가 본인에게는 비공개 글도 돌려준다. 함수는 작성 시각만 받아 공개 여부로 거르지 않는다.
    const posts = ['14', '15', '16', '17', '18', '21'].map((d) => at(`2026-12-${d}T10:00:00`));
    expect(countRecognizedCohortPosts(posts, cohort)).toBe(6);
  });
});

describe('toCohortChipState', () => {
  it('에러가 데이터보다 우선한다', () => {
    expect(toCohortChipState({ data: undefined, isError: true })).toEqual({ status: 'error' });
  });
  it('데이터가 없으면 로딩이다', () => {
    expect(toCohortChipState({ data: undefined, isError: false })).toEqual({ status: 'loading' });
  });
  it('null이면 기수 기간 없음이다', () => {
    expect(toCohortChipState({ data: null, isError: false })).toEqual({ status: 'none' });
  });
  it('0도 값이다', () => {
    expect(toCohortChipState({ data: 0, isError: false })).toEqual({ status: 'ready', count: 0 });
  });
});

describe('getThirtyPercentRuleProgress', () => {
  it.each([
    [0, false, 6],
    [5, false, 1],
    [6, true, 0],
    [7, true, 0],
  ])('%i개면 isMet=%s, remaining=%i', (count, isMet, remaining) => {
    expect(getThirtyPercentRuleProgress(count)).toEqual({ count, isMet, remaining });
  });
});
