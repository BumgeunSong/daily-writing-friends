import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { getBoardPosts, getPostContent, searchPosts } from './queries';

type Call = [method: string, ...args: unknown[]];

/** 테이블마다 호출 기록을 남기고 await하면 준비해 둔 결과를 돌려주는 체인형 가짜 클라이언트. */
function fakeSupabase(results: Record<string, unknown[]>) {
  const calls: Record<string, Call[]> = {};
  const client = {
    from(table: string) {
      const recorded = (calls[table] ??= []);
      const builder: Record<string, unknown> = {
        then: (resolve: (value: unknown) => void) => resolve({ data: results[table] ?? [], error: null }),
        maybeSingle: () => Promise.resolve({ data: (results[table] ?? [])[0] ?? null, error: null }),
      };
      for (const method of ['select', 'neq', 'eq', 'in', 'ilike', 'or', 'gt', 'order', 'range']) {
        builder[method] = (...args: unknown[]) => {
          recorded.push([method, ...args]);
          return builder;
        };
      }
      return builder;
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

const inFilter = (calls: Call[]) => calls.find(([method]) => method === 'in')?.slice(1);

describe('MCP post queries', () => {
  it('lists boards-scope posts only from boards the user joined, not from every board RLS lets through', async () => {
    const { client, calls } = fakeSupabase({
      user_board_permissions: [{ board_id: 'b-joined-1' }, { board_id: 'b-joined-2' }],
      posts: [],
    });

    await getBoardPosts(client, 'u1', { limit: 10, offset: 0 });

    expect(inFilter(calls.posts)).toEqual(['board_id', ['b-joined-1', 'b-joined-2']]);
  });

  it('searches boards-scope posts within joined boards too', async () => {
    const { client, calls } = fakeSupabase({
      user_board_permissions: [{ board_id: 'b-joined-1' }],
      posts: [],
    });

    await searchPosts(client, 'u1', '키워드', { scope: 'boards', limit: 10 });

    expect(inFilter(calls.posts)).toEqual(['board_id', ['b-joined-1']]);
  });

  it('returns nothing without querying posts when the user joined no board', async () => {
    const { client, calls } = fakeSupabase({ user_board_permissions: [] });

    expect(await getBoardPosts(client, 'u1', { limit: 10, offset: 0 })).toEqual([]);
    expect(calls.posts?.some(([method]) => method === 'range') ?? false).toBe(false);
  });

  it('intersects a board title filter with the joined boards', async () => {
    const { client, calls } = fakeSupabase({
      user_board_permissions: [{ board_id: 'b-joined' }],
      boards: [{ id: 'b-joined' }, { id: 'b-other' }],
      posts: [],
    });

    await getBoardPosts(client, 'u1', { board: '11기', limit: 10, offset: 0 });

    expect(inFilter(calls.posts)).toEqual(['board_id', ['b-joined']]);
  });

  it('does not look up joined boards for the mine scope', async () => {
    const { client, calls } = fakeSupabase({ posts: [] });

    await searchPosts(client, 'u1', 'x', { scope: 'mine', limit: 10 });

    expect(calls.user_board_permissions).toBeUndefined();
    expect(calls.posts.find(([m]) => m === 'eq')).toEqual(['eq', 'author_id', 'u1']);
  });

  it('reads a single post by id without a board filter so another board\'s all-members post is readable', async () => {
    const { client, calls } = fakeSupabase({
      posts: [{ id: 'p1', title: 't', content: '<p>x</p>', author_name: 'a', created_at: '2026-12-01T00:00:00Z', engagement_score: 0, boards: { title: '10기' } }],
    });

    const post = await getPostContent(client, 'p1');

    expect(post?.boardTitle).toBe('10기');
    expect(inFilter(calls.posts)).toBeUndefined();
    expect(calls.user_board_permissions).toBeUndefined();
  });
});
