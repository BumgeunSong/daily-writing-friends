import { beforeEach, describe, expect, it, vi } from 'vitest';

const boardResult = vi.hoisted(() => ({ value: { data: null as unknown, error: null as unknown } }));
const postsResult = vi.hoisted(() => ({ value: { data: [] as unknown, error: null as unknown } }));
const lte = vi.hoisted(() => vi.fn());

vi.mock('@/shared/external/supabaseClient', () => ({
  getSupabaseClient: () => ({
    from: (table: string) => {
      if (table === 'boards') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => boardResult.value }) }) };
      }
      const chain = {
        select: () => chain,
        eq: () => chain,
        gte: () => chain,
        lte: (...args: unknown[]) => {
          lte(...args);
          return Promise.resolve(postsResult.value);
        },
      };
      return chain;
    },
  }),
}));

import { fetchCohortPostDates } from './stats.api';

describe('fetchCohortPostDates', () => {
  beforeEach(() => {
    lte.mockClear();
    boardResult.value = { data: { first_day: '2026-12-06T15:00:00+00:00', last_day: '2026-12-31T14:59:59+00:00' }, error: null };
    postsResult.value = { data: [], error: null };
  });

  it('board 행이 없으면 null이다', async () => {
    boardResult.value = { data: null, error: null };
    expect(await fetchCohortPostDates('u1', 'b1')).toBeNull();
  });

  it.each([
    { first_day: null, last_day: '2026-12-31T14:59:59+00:00' },
    { first_day: '2026-12-06T15:00:00+00:00', last_day: null },
  ])('기간이 한쪽이라도 없으면 null이다 %o', async (board) => {
    boardResult.value = { data: board, error: null };
    expect(await fetchCohortPostDates('u1', 'b1')).toBeNull();
  });

  it('board 읽기 에러는 던진다', async () => {
    boardResult.value = { data: null, error: new Error('boards down') };
    await expect(fetchCohortPostDates('u1', 'b1')).rejects.toThrow('boards down');
  });

  it('글 읽기 에러는 던진다', async () => {
    postsResult.value = { data: null, error: new Error('posts down') };
    await expect(fetchCohortPostDates('u1', 'b1')).rejects.toThrow('posts down');
  });

  it('글이 없으면 빈 배열과 범위를 돌려준다', async () => {
    const result = await fetchCohortPostDates('u1', 'b1');
    expect(result?.createdAts).toEqual([]);
    expect(result?.range.lastDay.toISOString()).toBe('2026-12-31T14:59:59.000Z');
  });

  it('created_at이 null인 행은 버린다', async () => {
    postsResult.value = { data: [{ created_at: '2026-12-10T01:00:00Z' }, { created_at: null }], error: null };
    const result = await fetchCohortPostDates('u1', 'b1');
    expect(result?.createdAts).toHaveLength(1);
  });

  it('끝 경계는 last_day 초의 .999까지 조회한다', async () => {
    await fetchCohortPostDates('u1', 'b1');
    expect(lte).toHaveBeenCalledWith('created_at', '2026-12-31T14:59:59.999Z');
  });
});
