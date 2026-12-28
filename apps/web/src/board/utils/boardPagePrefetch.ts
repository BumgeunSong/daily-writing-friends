import type { QueryClient } from '@tanstack/react-query';
import { BOARD_FEED_PAGE_SIZE } from '@/board/utils/boardFeedConfig';
import { fetchPinnedNotices, fetchRecentPosts } from '@/post/external/post.api';
import { buildPinnedNoticesQueryKey } from '@/post/hooks/usePinnedNotices';
import { buildRecentPostsQueryKey, FEED_STALE_TIME_MS } from '@/post/hooks/useRecentPosts';
import type { Post } from '@/post/model/Post';
import { swallowError } from '@/shared/utils/swallowError';
import { blockedByUsersQueryKey } from '@/user/utils/userQueryKeys';

export interface BoardPagePrefetch {
  /** 접근 검사를 통과한 뒤에만 부른다. 이미 시작한 요청을 화면이 읽는 캐시 키에 연결한다. */
  commit: () => void;
  /** 접근 검사가 실패하면 부른다. 시작한 요청 결과는 캐시에 쓰지 않는다. */
  discard: () => void;
}

/**
 * 접근 검사와 병렬로 게시판 첫 화면 데이터 요청을 시작한다.
 * 요청 결과는 commit 전까지 쿼리 캐시에 닿지 않으므로, 접근이 거부되면 아무 데이터도 남지 않는다.
 */
export function startBoardPagePrefetch(
  queryClient: QueryClient,
  boardId: string,
  uid: string,
): BoardPagePrefetch {
  const blockedByUsers = queryClient.getQueryData<string[]>(blockedByUsersQueryKey(uid)) ?? [];
  const firstPage = fetchRecentPosts(boardId, BOARD_FEED_PAGE_SIZE, blockedByUsers);
  const pinnedNotices = fetchPinnedNotices(boardId);
  settleQuietly(firstPage);
  settleQuietly(pinnedNotices);

  return {
    commit: () => {
      const firstPageAttempt = firstAttemptOnly(firstPage, () =>
        fetchRecentPosts(boardId, BOARD_FEED_PAGE_SIZE, blockedByUsers),
      );
      void queryClient.prefetchInfiniteQuery<Post[]>(
        buildRecentPostsQueryKey(boardId, blockedByUsers),
        ({ pageParam = null }) =>
          pageParam === null
            ? firstPageAttempt()
            : fetchRecentPosts(boardId, BOARD_FEED_PAGE_SIZE, blockedByUsers, pageParam),
        { staleTime: FEED_STALE_TIME_MS },
      );
      const pinnedNoticesAttempt = firstAttemptOnly(pinnedNotices, () => fetchPinnedNotices(boardId));
      void queryClient.prefetchQuery(buildPinnedNoticesQueryKey(boardId), pinnedNoticesAttempt, {
        staleTime: FEED_STALE_TIME_MS,
      });
    },
    discard: () => undefined,
  };
}

/**
 * 이미 시작한 요청 결과는 첫 시도에만 돌려준다. 그 요청이 실패하면 쿼리 재시도가 같은 거부를 되풀이하지 않고 새로 요청한다.
 */
function firstAttemptOnly<T>(started: Promise<T>, refetch: () => Promise<T>): () => Promise<T> {
  let attempts = 0;
  return () => (attempts++ === 0 ? started : refetch());
}

/** commit/discard 이전에 실패해도 처리되지 않은 거부가 되지 않게 한다. 실패는 commit 뒤 쿼리 상태로 드러난다. */
function settleQuietly(promise: Promise<unknown>): void {
  void swallowError(promise, '미리 보낸 요청의 실패는 commit 뒤 쿼리 상태로 드러난다');
}
