import { describe, expect, it } from 'vitest';
import {
  formatStartDateChip,
  isUserWaitlisted,
  nextCohortMenuLabel,
  resolveJoinDestination,
} from './joinRouting';

describe('isUserWaitlisted', () => {
  it('명단에 userId가 있으면 true', () => {
    expect(isUserWaitlisted(['a', 'b'], 'b')).toBe(true);
  });
  it('명단에 없으면 false', () => {
    expect(isUserWaitlisted(['a'], 'b')).toBe(false);
  });
  it('명단이나 userId가 없으면 false', () => {
    expect(isUserWaitlisted(undefined, 'b')).toBe(false);
    expect(isUserWaitlisted(['a'], undefined)).toBe(false);
  });
});

describe('resolveJoinDestination', () => {
  it('대기자는 active 여부와 무관하게 안내 페이지', () => {
    expect(resolveJoinDestination({ isActive: true, isInWaitingList: true })).toBe(
      '/join/already-applied',
    );
    expect(resolveJoinDestination({ isActive: false, isInWaitingList: true })).toBe(
      '/join/already-applied',
    );
  });
  it('대기자가 아닌 active 유저는 active-user 폼', () => {
    expect(resolveJoinDestination({ isActive: true, isInWaitingList: false })).toBe(
      '/join/form/active-user',
    );
  });
  it('그 외는 온보딩', () => {
    expect(resolveJoinDestination({ isActive: false, isInWaitingList: false })).toBe(
      '/join/onboarding',
    );
  });
});

describe('nextCohortMenuLabel', () => {
  it('기수가 있으면 N기 신청하기', () => {
    expect(nextCohortMenuLabel(12)).toBe('12기 신청하기');
  });
  it('기수가 없으면 다음 기수 신청하기', () => {
    expect(nextCohortMenuLabel(undefined)).toBe('다음 기수 신청하기');
    expect(nextCohortMenuLabel(0)).toBe('다음 기수 신청하기');
  });
});

describe('formatStartDateChip', () => {
  it('요일까지 붙여 포맷한다', () => {
    const firstDay = { toDate: () => new Date(2026, 11, 21) };
    expect(formatStartDateChip(firstDay)).toBe('12월 21일 월요일에 시작해요');
  });
  it('시작일이 없으면 null', () => {
    expect(formatStartDateChip(undefined)).toBeNull();
  });
});
