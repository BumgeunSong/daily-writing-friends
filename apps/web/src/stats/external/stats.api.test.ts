import { describe, expect, it } from 'vitest';

import { MAEGEUL_POODLE_USER_ID } from '@/post/utils/noticeRules';
import { fetchActivityCountsFromSupabase, mapToPostDateRows } from './stats.api';

describe('posts_feed 뷰의 게시 날짜 로우를 파싱할 때', () => {
  it('작성자와 날짜가 모두 있으면 그대로 유지한다', () => {
    expect(
      mapToPostDateRows([
        { author_id: 'u1', created_at: '2026-01-01T00:00:00Z', is_notice: false },
        { author_id: 'u2', created_at: '2026-01-02T00:00:00Z', is_notice: false },
      ]),
    ).toEqual([
      { author_id: 'u1', created_at: '2026-01-01T00:00:00Z' },
      { author_id: 'u2', created_at: '2026-01-02T00:00:00Z' },
    ]);
  });

  it('작성자나 날짜가 널이면 스트릭 오염을 막기 위해 버린다', () => {
    expect(
      mapToPostDateRows([
        { author_id: 'u1', created_at: '2026-01-01T00:00:00Z', is_notice: false },
        { author_id: null, created_at: '2026-01-02T00:00:00Z', is_notice: false },
        { author_id: 'u3', created_at: null, is_notice: false },
        { author_id: null, created_at: null, is_notice: false },
      ]),
    ).toEqual([{ author_id: 'u1', created_at: '2026-01-01T00:00:00Z' }]);
  });

  it('공지 글은 작성 수와 연속 작성 통계에서 제외한다', () => {
    expect(
      mapToPostDateRows([
        { author_id: 'u1', created_at: '2026-01-01T00:00:00Z', is_notice: false },
        { author_id: 'poodle', created_at: '2026-01-01T00:00:00Z', is_notice: true },
      ]),
    ).toEqual([{ author_id: 'u1', created_at: '2026-01-01T00:00:00Z' }]);
  });

  it('로우가 없으면 빈 배열을 반환한다', () => {
    expect(mapToPostDateRows([])).toEqual([]);
  });
});

describe('활동 지표를 셀 때', () => {
  it('매글푸들이 보낸 댓글/답글은 세지 않는다', async () => {
    await expect(fetchActivityCountsFromSupabase(MAEGEUL_POODLE_USER_ID, 'u1', 7)).resolves.toEqual({
      commentings: 0,
      replyings: 0,
    });
  });

  it('매글푸들에게 보낸 활동도 세지 않는다', async () => {
    await expect(fetchActivityCountsFromSupabase('u1', MAEGEUL_POODLE_USER_ID, 7)).resolves.toEqual({
      commentings: 0,
      replyings: 0,
    });
  });
});
