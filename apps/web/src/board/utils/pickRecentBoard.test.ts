import { describe, expect, it } from 'vitest';
import type { Board } from '@/board/model/Board';
import { createTimestamp } from '@/shared/model/Timestamp';
import { pickRecentBoard } from './pickRecentBoard';

// 기수는 금요일 23:59:59.999 KST(= 14:59:59.999Z)에 끝나고 월요일 00:00 KST(= 일요일 15:00Z)에 시작한다.
const COHORT_28 = { first: '2026-11-29T15:00:00.000Z', last: '2026-12-11T14:59:59.999Z' };
const COHORT_29 = { first: '2026-12-13T15:00:00.000Z', last: '2026-12-25T14:59:59.999Z' };

function board(id: string, period?: { first?: string; last?: string }): Board {
  return {
    id,
    title: id,
    description: '',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    firstDay: period?.first ? createTimestamp(new Date(period.first)) : undefined,
    lastDay: period?.last ? createTimestamp(new Date(period.last)) : undefined,
    waitingUsersIds: [],
  };
}

const at = (iso: string) => new Date(iso);
const pickedId = (boards: Board[], now: string) => pickRecentBoard(boards, at(now))?.id ?? null;

describe('권한 있는 게시판 중에서 최근 게시판을 고를 때', () => {
  const boards = [board('c28', COHORT_28), board('c29', COHORT_29)];

  it('평일에는 진행 중인 기수를 고른다', () => {
    expect(pickedId(boards, '2026-12-09T03:00:00.000Z')).toBe('c28');
  });

  it('금요일 23:59:59.999 KST까지는 진행 중인 기수를 고른다', () => {
    expect(pickedId(boards, '2026-12-11T14:59:59.999Z')).toBe('c28');
  });

  it('토요일 00:00 KST부터는 다음 기수가 있으면 예정된 기수를 고른다', () => {
    expect(pickedId(boards, '2026-12-11T15:00:00.000Z')).toBe('c29');
  });

  it('일요일에도 예정된 기수를 고른다', () => {
    expect(pickedId(boards, '2026-12-13T03:00:00.000Z')).toBe('c29');
  });

  it('월요일 00:00 KST 직전까지는 예정, 정각부터는 진행 중인 기수다', () => {
    expect(pickedId(boards, '2026-12-13T14:59:59.999Z')).toBe('c29');
    expect(pickedId(boards, '2026-12-13T15:00:00.000Z')).toBe('c29');
  });

  it('다음 기수가 없으면 주말에는 방금 끝난 기수에 남는다', () => {
    expect(pickedId([board('c28', COHORT_28)], '2026-12-13T03:00:00.000Z')).toBe('c28');
  });

  it('예정된 기수가 여럿이면 가장 가까운 것을 고른다', () => {
    const later = board('c30', { first: '2027-01-10T15:00:00.000Z', last: '2027-01-22T14:59:59.999Z' });
    expect(pickedId([later, ...boards], '2026-12-12T03:00:00.000Z')).toBe('c29');
  });

  it('끝난 기수가 여럿이면 가장 최근에 끝난 것을 고른다', () => {
    const old = board('c27', { first: '2026-11-01T15:00:00.000Z', last: '2026-11-13T14:59:59.999Z' });
    expect(pickedId([old, board('c28', COHORT_28)], '2026-12-20T00:00:00.000Z')).toBe('c28');
  });

  it('권한 있는 게시판이 없으면 null이다', () => {
    expect(pickRecentBoard([], at('2026-12-12T00:00:00.000Z'))).toBeNull();
  });
});

describe('진행 중인 기수가 여럿일 때', () => {
  const early = board('early', { first: '2026-12-01T00:00:00.000Z', last: '2026-12-31T00:00:00.000Z' });
  const late = board('late', { first: '2026-12-05T00:00:00.000Z', last: '2026-12-31T00:00:00.000Z' });
  const now = '2026-12-10T00:00:00.000Z';

  it('가장 늦게 시작한 기수를 고른다', () => {
    expect(pickedId([early, late], now)).toBe('late');
  });

  it('입력 순서가 달라도 같은 결과다', () => {
    expect(pickedId([late, early], now)).toBe('late');
  });

  it('시작 시각까지 같으면 id가 작은 쪽으로 정해 항상 하나로 고른다', () => {
    const twinA = board('a', { first: '2026-12-05T00:00:00.000Z', last: '2026-12-31T00:00:00.000Z' });
    const twinB = board('b', { first: '2026-12-05T00:00:00.000Z', last: '2026-12-31T00:00:00.000Z' });
    expect(pickedId([twinB, twinA], now)).toBe('a');
    expect(pickedId([twinA, twinB], now)).toBe('a');
  });
});

describe('기간 정보가 없는 게시판이 섞여 있을 때', () => {
  it('기간이 없는 게시판은 상시 진행 중으로 본다', () => {
    expect(pickedId([board('always')], '2026-12-12T00:00:00.000Z')).toBe('always');
  });

  it('기간 있는 진행 중 기수가 상시 게시판보다 앞선다', () => {
    expect(pickedId([board('always'), board('c28', COHORT_28)], '2026-12-09T03:00:00.000Z')).toBe('c28');
  });

  // 한쪽만 비어 있어도 비어 있는 쪽만 열린 것으로 본다.
  it('시작일만 없으면 종료일 전까지 진행 중이고 지나면 끝난 기수다', () => {
    const noStart = board('no-start', { last: '2026-12-20T00:00:00.000Z' });
    const later = board('later', { first: '2026-12-25T00:00:00.000Z', last: '2026-12-31T00:00:00.000Z' });
    expect(pickedId([later, noStart], '2026-12-10T00:00:00.000Z')).toBe('no-start');
    expect(pickedId([later, noStart], '2026-12-22T00:00:00.000Z')).toBe('later');
    expect(pickedId([noStart], '2026-12-22T00:00:00.000Z')).toBe('no-start');
  });

  it('종료일만 없으면 시작 전에는 예정이고 시작 후에는 계속 진행 중이다', () => {
    const noEnd = board('no-end', { first: '2026-12-20T00:00:00.000Z' });
    const ended = board('ended', { first: '2026-11-01T00:00:00.000Z', last: '2026-11-13T00:00:00.000Z' });
    expect(pickedId([ended, noEnd], '2026-12-10T00:00:00.000Z')).toBe('no-end');
    expect(pickedId([ended, noEnd], '2027-06-01T00:00:00.000Z')).toBe('no-end');
    const running = board('running', { first: '2026-12-05T00:00:00.000Z', last: '2026-12-31T00:00:00.000Z' });
    expect(pickedId([noEnd, running], '2026-12-10T00:00:00.000Z')).toBe('running');
  });
});
