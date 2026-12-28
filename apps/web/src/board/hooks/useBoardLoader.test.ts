import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@/shared/hooks/useAuth';
import { queryClient } from '@/shared/lib/queryClient';
import { SESSION_KEYS, sessionStore } from '@/shared/lib/storage';
import { getCurrentUser } from '@/shared/utils/authUtils';
import { fetchPinnedNotices, fetchRecentPosts } from '@/post/external/post.api';
import { buildPinnedNoticesQueryKey } from '@/post/hooks/usePinnedNotices';
import { buildRecentPostsQueryKey } from '@/post/hooks/useRecentPosts';
import { fetchUser } from '@/user/external/user.api';
import { boardLoader } from './useBoardLoader';

vi.mock('@sentry/react', async () => {
  const actual = await vi.importActual('@sentry/react');
  return {
    ...actual,
    startSpan: vi.fn((_options, callback: () => unknown) => callback()),
  };
});

vi.mock('@/shared/utils/authUtils', () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock('@/user/external/user.api', () => ({
  fetchUser: vi.fn(),
}));

vi.mock('@/post/external/post.api', () => ({
  fetchRecentPosts: vi.fn(),
  fetchPinnedNotices: vi.fn(),
}));

const mockedFetchRecentPosts = vi.mocked(fetchRecentPosts);
const mockedFetchPinnedNotices = vi.mocked(fetchPinnedNotices);
const mockedGetCurrentUser = vi.mocked(getCurrentUser);
const mockedFetchUser = vi.mocked(fetchUser);

const boardId = 'board-1';
const loadBoard = () => boardLoader({ params: { boardId } } as never);

const mockUser: AuthUser = {
  uid: 'user-1',
  email: 'user@test.com',
  displayName: 'User',
  photoURL: null,
};

function resetSharedStateBetweenTests() {
  vi.clearAllMocks();
  queryClient.clear();
  mockedFetchRecentPosts.mockResolvedValue([]);
  mockedFetchPinnedNotices.mockResolvedValue([]);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
}

describe('boardLoader caching contract', () => {
  beforeEach(() => {
    resetSharedStateBetweenTests();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reuses cached user data across repeat navigations', async () => {
    mockedGetCurrentUser.mockResolvedValue(mockUser);
    mockedFetchUser.mockResolvedValue({
      boardPermissions: {
        [boardId]: 'read',
      },
    } as unknown as Awaited<ReturnType<typeof fetchUser>>);

    await loadBoard();
    await loadBoard();

    expect(mockedFetchUser).toHaveBeenCalledTimes(1);
  });
});

describe('참여하지 않은 기수의 게시판으로 들어온 유저', () => {
  beforeEach(() => {
    resetSharedStateBetweenTests();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('권한이 없으면 게시판 데이터를 받으면 안 된다', async () => {
    mockedGetCurrentUser.mockResolvedValue(mockUser);
    mockedFetchUser.mockResolvedValue({
      boardPermissions: { 'other-board': 'read' },
    } as unknown as Awaited<ReturnType<typeof fetchUser>>);

    const thrown = await loadBoard().catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(403);
  });

  it('권한 목록이 비어 있어도 게시판 데이터를 받으면 안 된다', async () => {
    mockedGetCurrentUser.mockResolvedValue(mockUser);
    mockedFetchUser.mockResolvedValue({
      boardPermissions: {},
    } as unknown as Awaited<ReturnType<typeof fetchUser>>);

    const thrown = await loadBoard().catch((error: unknown) => error);

    expect((thrown as Response).status).toBe(403);
  });
});

describe('세션이 없는 상태로 게시판 URL에 들어온 방문자', () => {
  beforeEach(() => {
    resetSharedStateBetweenTests();
    sessionStore.remove(SESSION_KEYS.RETURN_TO);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('권한 검사를 건너뛴 채 게시판이 열리면 안 된다', async () => {
    mockedGetCurrentUser.mockResolvedValue(null);

    const thrown = await loadBoard().catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(302);
    expect((thrown as Response).headers.get('Location')).toBe('/login');
    expect(mockedFetchUser).not.toHaveBeenCalled();
  });

  it('로그인 후 돌아올 게시판 경로를 기억한다', async () => {
    mockedGetCurrentUser.mockResolvedValue(null);

    await loadBoard().catch(() => undefined);

    expect(sessionStore.get(SESSION_KEYS.RETURN_TO)).toBe(`/board/${boardId}`);
  });
});

const memberWithAccess = {
  boardPermissions: { [boardId]: 'read' },
} as unknown as Awaited<ReturnType<typeof fetchUser>>;

const recentPostsKey = buildRecentPostsQueryKey(boardId, []);
const pinnedNoticesKey = buildPinnedNoticesQueryKey(boardId);

describe('게시판 첫 진입에서 글 목록을 로더가 미리 받는다', () => {
  beforeEach(() => {
    resetSharedStateBetweenTests();
    mockedGetCurrentUser.mockResolvedValue(mockUser);
    mockedFetchRecentPosts.mockResolvedValue([]);
    mockedFetchPinnedNotices.mockResolvedValue([]);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('권한 조회가 끝나기 전에 글 목록 요청을 먼저 보낸다', async () => {
    mockedFetchUser.mockReturnValue(new Promise(() => undefined));

    loadBoard().catch(() => undefined);

    await vi.waitFor(() => expect(mockedFetchRecentPosts).toHaveBeenCalledTimes(1));
    expect(mockedFetchPinnedNotices).toHaveBeenCalledWith(boardId);
  });

  it('권한이 확인되면 화면이 읽는 캐시 키에 글 목록이 들어 있다', async () => {
    const posts = [{ id: 'post-1' }] as never;
    mockedFetchRecentPosts.mockResolvedValue(posts);
    mockedFetchUser.mockResolvedValue(memberWithAccess);

    await loadBoard();

    await vi.waitFor(() =>
      expect(queryClient.getQueryData(recentPostsKey)).toEqual({ pages: [posts], pageParams: [undefined] }),
    );
    expect(queryClient.getQueryData(pinnedNoticesKey)).toEqual([]);
  });

  it('화면이 같은 키로 목록을 읽어도 글 요청은 한 번이다', async () => {
    mockedFetchUser.mockResolvedValue(memberWithAccess);

    await loadBoard();
    await queryClient.fetchInfiniteQuery(recentPostsKey, () => mockedFetchRecentPosts(boardId, 7, []), {
      staleTime: 30_000,
    });

    expect(mockedFetchRecentPosts).toHaveBeenCalledTimes(1);
  });

  it('차단한 유저 목록이 캐시에 있으면 그 목록으로 키를 만든다', async () => {
    queryClient.setQueryData(['blockedByUsers', mockUser.uid], ['blocker-1']);
    mockedFetchUser.mockResolvedValue(memberWithAccess);

    await loadBoard();

    await vi.waitFor(() =>
      expect(queryClient.getQueryData(buildRecentPostsQueryKey(boardId, ['blocker-1']))).toBeDefined(),
    );
    expect(mockedFetchRecentPosts).toHaveBeenCalledWith(boardId, 7, ['blocker-1']);
  });

  it('미리 보낸 글 요청이 일시 오류로 실패해도 재시도에서 다시 요청해 목록을 채운다', async () => {
    const posts = [{ id: 'post-1' }] as never;
    mockedFetchRecentPosts.mockRejectedValueOnce(new Error('flaky')).mockResolvedValue(posts);
    mockedFetchUser.mockResolvedValue(memberWithAccess);

    await loadBoard();

    await vi.waitFor(
      () => expect(queryClient.getQueryData(recentPostsKey)).toEqual({ pages: [posts], pageParams: [undefined] }),
      { timeout: 4000 },
    );
    expect(mockedFetchRecentPosts).toHaveBeenCalledTimes(2);
  });

  it('권한이 없으면 미리 받은 글 목록을 캐시에 쓰지 않고 403을 던진다', async () => {
    mockedFetchRecentPosts.mockResolvedValue([{ id: 'secret' }] as never);
    mockedFetchUser.mockResolvedValue({
      boardPermissions: { 'other-board': 'read' },
    } as unknown as Awaited<ReturnType<typeof fetchUser>>);

    const thrown = await loadBoard().catch((error: unknown) => error);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect((thrown as Response).status).toBe(403);
    expect(queryClient.getQueryData(recentPostsKey)).toBeUndefined();
    expect(queryClient.getQueryData(pinnedNoticesKey)).toBeUndefined();
  });

  it('권한이 없는 채로 미리 보낸 글 요청이 실패해도 처리되지 않은 거부가 남지 않는다', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    mockedFetchRecentPosts.mockRejectedValue(new Error('rls'));
    mockedFetchPinnedNotices.mockRejectedValue(new Error('rls'));
    mockedFetchUser.mockResolvedValue({
      boardPermissions: {},
    } as unknown as Awaited<ReturnType<typeof fetchUser>>);

    await loadBoard().catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 10));
    process.off('unhandledRejection', unhandled);

    expect(unhandled).not.toHaveBeenCalled();
  });
});
