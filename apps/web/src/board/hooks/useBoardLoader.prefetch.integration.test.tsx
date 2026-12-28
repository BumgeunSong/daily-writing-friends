import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { signInWithEmail, signOutUser } from '@/shared/auth/supabaseAuth';
import { queryClient } from '@/shared/lib/queryClient';
import { buildPinnedNoticesQueryKey } from '@/post/hooks/usePinnedNotices';
import { buildRecentPostsQueryKey } from '@/post/hooks/useRecentPosts';
import { makePostRow } from '@/test/fixtures/post';
import { server } from '@/test/msw/server';
import { deferred } from '@/test/utils/deferred';
import { fetchRecentPosts } from '@/post/external/post.api';
import { createUserIfNotExistsViaCache, fetchUser } from '@/user/external/user.api';
import { blockedByUsersQueryKey, userQueryKey } from '@/user/utils/userQueryKeys';
import { boardLoader } from './useBoardLoader';

/**
 * 시임: 라우트 로더 ↔ 쿼리 캐시. 접근 검사와 글 목록 요청이 병렬로 나가고,
 * 결과는 접근이 확인된 뒤에만 화면이 읽는 캐시 키에 연결된다.
 */

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';
const UID = '11111111-1111-4111-8111-111111111111';
const BOARD_ID = 'board-1';

const USER_ROW = {
  id: UID,
  real_name: '홍길동',
  nickname: '글쓴이',
  email: `${UID}@test.local`,
  profile_photo_url: null,
  bio: null,
  phone_number: null,
  kakao_id: null,
  referrer: null,
  onboarding_complete: true,
  timezone: null,
  known_buddy_uid: null,
};

const recentPostsKey = buildRecentPostsQueryKey(BOARD_ID, []);
const pinnedNoticesKey = buildPinnedNoticesQueryKey(BOARD_ID);

interface Backend {
  requests: string[];
  usersGate?: Promise<void>;
  permissions?: Array<{ board_id: string; permission: string }>;
  feedFailures?: number;
  feedRejectedAlways?: boolean;
  feedUrls?: string[];
}

function stubBackend(backend: Backend): void {
  let remainingFeedFailures = backend.feedFailures ?? 0;
  server.use(
    http.get(`${SUPABASE_URL}/rest/v1/users`, async () => {
      backend.requests.push('users');
      await backend.usersGate;
      return HttpResponse.json(USER_ROW);
    }),
    http.get(`${SUPABASE_URL}/rest/v1/user_board_permissions`, () =>
      HttpResponse.json(backend.permissions ?? [{ board_id: BOARD_ID, permission: 'read' }]),
    ),
    http.get(`${SUPABASE_URL}/rest/v1/posts_feed`, ({ request }) => {
      const isPinnedQuery = new URL(request.url).searchParams.get('notice_pinned_at') === 'not.is.null';
      backend.requests.push(isPinnedQuery ? 'pinned' : 'feed');
      if (!isPinnedQuery) backend.feedUrls?.push(request.url);
      if (backend.feedRejectedAlways) {
        return HttpResponse.json({ message: 'rls' }, { status: 500 });
      }
      if (!isPinnedQuery && remainingFeedFailures > 0) {
        remainingFeedFailures -= 1;
        return HttpResponse.json({ message: 'flaky' }, { status: 500 });
      }
      return HttpResponse.json(isPinnedQuery ? [] : [makePostRow({ id: 'p1', board_id: BOARD_ID })]);
    }),
  );
}

const loadBoard = () => boardLoader({ params: { boardId: BOARD_ID } } as never);

describe('게시판 첫 진입에서 글 목록을 로더가 미리 받는다', () => {
  beforeEach(async () => {
    queryClient.clear();
    await signInWithEmail(`${UID}@test.local`, 'pw');
  });
  afterEach(async () => {
    await signOutUser();
  });

  it('권한 조회 응답을 기다리는 동안에도 글 목록 요청이 먼저 나간다', async () => {
    const usersGate = deferred();
    const backend: Backend = { requests: [], usersGate: usersGate.promise };
    stubBackend(backend);

    const loading = loadBoard();

    await expect.poll(() => backend.requests).toContain('feed');
    expect(backend.requests).toContain('pinned');
    usersGate.resolve();
    await loading;
  });

  it('권한이 확인되면 화면이 읽는 캐시 키에 글 목록이 들어 있다', async () => {
    stubBackend({ requests: [] });

    await loadBoard();

    await expect
      .poll(() => queryClient.getQueryData<{ pages: Array<Array<{ id: string }>> }>(recentPostsKey)?.pages[0]?.[0]?.id)
      .toBe('p1');
    await expect.poll(() => queryClient.getQueryData(pinnedNoticesKey)).toEqual([]);
  });

  it('권한이 없으면 미리 받은 글 목록을 캐시에 쓰지 않고 403으로 막는다', async () => {
    const backend: Backend = { requests: [], permissions: [{ board_id: 'other-board', permission: 'read' }] };
    stubBackend(backend);

    const thrown = await loadBoard().catch((error: unknown) => error);
    await expect.poll(() => backend.requests).toContain('feed');

    expect((thrown as Response).status).toBe(403);
    expect(queryClient.getQueryData(recentPostsKey)).toBeUndefined();
    expect(queryClient.getQueryData(pinnedNoticesKey)).toBeUndefined();
  });

  it('권한이 없는 채로 미리 보낸 글 요청이 실패해도 처리되지 않은 거부가 남지 않는다', async () => {
    const unhandled: unknown[] = [];
    const recordUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', recordUnhandled);
    const backend: Backend = { requests: [], permissions: [], feedRejectedAlways: true };
    stubBackend(backend);

    await loadBoard().catch(() => undefined);
    await expect.poll(() => backend.requests).toContain('feed');
    await new Promise((resolve) => setTimeout(resolve, 50));
    process.off('unhandledRejection', recordUnhandled);

    expect(unhandled).toEqual([]);
  });

  it('차단한 유저 목록이 캐시에 있으면 그 목록으로 만든 키에 글 목록이 들어 있고 요청에도 반영된다', async () => {
    const backend: Backend = { requests: [], feedUrls: [] };
    stubBackend(backend);
    queryClient.setQueryData(blockedByUsersQueryKey(UID), ['blocker-1']);

    await loadBoard();

    await expect
      .poll(() => queryClient.getQueryData(buildRecentPostsQueryKey(BOARD_ID, ['blocker-1'])))
      .toBeDefined();
    expect(decodeURIComponent(backend.feedUrls?.[0] ?? '')).toContain('blocker-1');
  });

  it('화면이 같은 키로 목록을 읽어도 글 요청은 한 번이다', async () => {
    const backend: Backend = { requests: [] };
    stubBackend(backend);

    await loadBoard();
    await queryClient.fetchInfiniteQuery(
      recentPostsKey,
      ({ pageParam = null }) => fetchRecentPosts(BOARD_ID, 7, [], pageParam),
      { staleTime: 30_000 },
    );

    expect(backend.requests.filter((name) => name === 'feed')).toHaveLength(1);
  });

  it('미리 보낸 글 요청이 일시 오류로 실패해도 재시도에서 다시 받아 목록을 채운다', async () => {
    stubBackend({ requests: [], feedFailures: 1 });

    await loadBoard();

    await expect
      .poll(() => queryClient.getQueryData<{ pages: Array<Array<{ id: string }>> }>(recentPostsKey)?.pages[0]?.[0]?.id, {
        timeout: 4000,
      })
      .toBe('p1');
  });
});

describe('로그인 직후 유저 행 확인이 로더의 유저 조회와 만난다', () => {
  beforeEach(() => {
    queryClient.clear();
  });

  const authUser = { uid: UID, email: `${UID}@test.local`, displayName: '홍길동', photoURL: null };

  it('같은 유저를 동시에 조회해도 users 요청은 한 번이다', async () => {
    const backend: Backend = { requests: [] };
    stubBackend(backend);

    await Promise.all([
      createUserIfNotExistsViaCache(authUser),
      queryClient.ensureQueryData({ queryKey: userQueryKey(UID), queryFn: () => fetchUser(UID) }),
    ]);

    expect(backend.requests.filter((name) => name === 'users')).toHaveLength(1);
  });

  it('이미 캐시된 유저가 있으면 users를 다시 읽지 않고 새로 만들지 않는다', async () => {
    const backend: Backend = { requests: [] };
    stubBackend(backend);
    queryClient.setQueryData(userQueryKey(UID), { uid: UID });

    const created = await createUserIfNotExistsViaCache(authUser);

    expect(created).toBe(false);
    expect(backend.requests).toEqual([]);
  });

  it('새 행을 만들면 캐시된 null이 남지 않아 다음 조회가 새 행을 읽는다', async () => {
    let userExists = false;
    server.use(
      http.get(`${SUPABASE_URL}/rest/v1/users`, () =>
        userExists
          ? HttpResponse.json(USER_ROW)
          : HttpResponse.json({ code: 'PGRST116', message: 'no rows' }, { status: 406 }),
      ),
      http.get(`${SUPABASE_URL}/rest/v1/user_board_permissions`, () => HttpResponse.json([])),
      http.post(`${SUPABASE_URL}/rest/v1/users`, () => {
        userExists = true;
        return new HttpResponse(null, { status: 201 });
      }),
    );

    const created = await createUserIfNotExistsViaCache(authUser);
    const loaded = await queryClient.fetchQuery({ queryKey: userQueryKey(UID), queryFn: () => fetchUser(UID) });

    expect(created).toBe(true);
    expect(loaded?.uid).toBe(UID);
  });
});
