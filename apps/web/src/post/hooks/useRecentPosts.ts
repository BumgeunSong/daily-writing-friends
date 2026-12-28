import { useInfiniteQuery } from "@tanstack/react-query";
import { fetchRecentPosts } from '@/post/external/post.api';
import type { Post } from '@/post/model/Post';
import { useAuth } from '@/shared/hooks/useAuth';
import { useBlockedByUsers } from '@/user/hooks/useBlockedByUsers';

/** 게시판 피드 쿼리의 신선도. 로더 prefetch도 같은 값을 써서 화면이 받은 결과를 바로 쓴다. */
export const FEED_STALE_TIME_MS = 1000 * 30;

/**
 * QueryKey for the recent-posts infinite query. Co-located with the hook so
 * `invalidatePostCaches` and any future cache reader stays in lock-step.
 */
export function buildRecentPostsQueryKey(boardId: string, blockedByUsers: string[]) {
  return ['posts', boardId, blockedByUsers] as const;
}

/**
 * Pure cursor mapper for the recent-posts infinite query.
 * Returns the last post's createdAt as the next page cursor, or undefined
 * when the page is empty (signals end-of-list to TanStack).
 */
export function getRecentPostsNextPageParam(lastPage: Post[]): Date | undefined {
  const lastPost = lastPage[lastPage.length - 1];
  return lastPost ? lastPost.createdAt.toDate() : undefined;
}

/**
 * 최근 게시글 목록을 불러오는 커스텀 훅 (createdAt 내림차순, blockedBy 기반 서버사이드 필터링)
 * @param boardId 게시판 ID
 * @param limitCount 페이지당 글 개수
 */
export const useRecentPosts = (
    boardId: string,
    limitCount: number
) => {
    const { currentUser } = useAuth();
    const { data: blockedByUsers } = useBlockedByUsers(currentUser?.uid);

    // Don't gate on !!blockedByUsers: fire posts query immediately with the
    // empty default; queryKey changes and TanStack refetches if a non-empty
    // list resolves later. Strips one Supabase RTT from boardFeed's LCP path.
    const effectiveBlockedByUsers = blockedByUsers ?? [];
    const queryResult = useInfiniteQuery<Post[]>(
        buildRecentPostsQueryKey(boardId, effectiveBlockedByUsers),
        ({ pageParam = null }) => fetchRecentPosts(boardId, limitCount, effectiveBlockedByUsers, pageParam),
        {
            enabled: !!boardId && !!currentUser?.uid,
            getNextPageParam: getRecentPostsNextPageParam,
            meta: {
                errorContext: 'Loading board posts',
                feature: 'board-view',
                boardId,
            },
            staleTime: FEED_STALE_TIME_MS,
            cacheTime: 1000 * 60 * 5,
            refetchOnWindowFocus: true,
        }
    );

    return {
        ...queryResult,
        blockedByUsers: blockedByUsers ?? [],
    };
};
