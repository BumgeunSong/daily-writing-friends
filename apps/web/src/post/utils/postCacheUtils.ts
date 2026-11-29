import type { QueryClient } from '@tanstack/react-query';
import type { Post } from '@/post/model/Post';
import { MORE_FROM_AUTHOR_QUERY_ROOT, postQueryKey } from '@/post/utils/postQueryKeys';
import { queryClient } from '@/shared/lib/queryClient';
import { isWorkingDay } from '@/shared/utils/dateUtils';
import { streakQueryKey } from '@/stats/utils/statsQueryKeys';

/**
 * Seed the TanStack Query cache from a list page so PostDetailPage's
 * useQuery (and postDetailLoader's ensureQueryData) hits cache instantly.
 *
 * Skips the write when an entry already exists, so a fresher detail-page
 * fetch (e.g. updated countOfComments) is never regressed by older list data
 * within the 60s staleTime window.
 */
export function seedPostCache(client: QueryClient, post: Post): void {
  if (!post.content) return;
  const key = postQueryKey(post.boardId, post.id);
  if (client.getQueryData(key) !== undefined) return;
  client.setQueryData(key, post);
}

export function invalidatePostCaches(boardId: string, authorId: string) {
  queryClient.invalidateQueries({ queryKey: ['posts', boardId] });
  queryClient.invalidateQueries({ queryKey: ['bestPosts', boardId] });
  queryClient.invalidateQueries({ queryKey: ['userPostings', authorId] });
  invalidateMoreFromAuthorCaches();
}

/** 글을 발행·수정·삭제하면 어떤 작성자의 더보기 목록도 낡을 수 있어 접두 키로 한 번에 낡게 표시한다. */
export function invalidateMoreFromAuthorCaches() {
  queryClient.invalidateQueries({ queryKey: MORE_FROM_AUTHOR_QUERY_ROOT });
}

export function invalidateDraftCaches(authorId: string, draftId: string, boardId: string) {
  queryClient.removeQueries({
    queryKey: ['draft', authorId, draftId, boardId],
    exact: true,
  });
  queryClient.invalidateQueries({ queryKey: ['drafts', authorId] });
}

export function optimisticallyUpdatePostingStreak(authorId: string) {
  const todayIsWorkingDay = isWorkingDay(new Date());
  if (!todayIsWorkingDay) {
    return;
  }

  const postingStreakQueryKey = streakQueryKey(authorId);
  const cachedStreakData = queryClient.getQueryData<{ streak: boolean[] }>(postingStreakQueryKey);

  const hasValidStreakCache = cachedStreakData && cachedStreakData.streak.length > 0;

  if (hasValidStreakCache) {
    const streakWithTodayMarkedAsPosted = [...cachedStreakData.streak];
    const todayIndex = streakWithTodayMarkedAsPosted.length - 1;
    streakWithTodayMarkedAsPosted[todayIndex] = true;
    queryClient.setQueryData(postingStreakQueryKey, { streak: streakWithTodayMarkedAsPosted });
  } else if (!cachedStreakData) {
    queryClient.invalidateQueries({ queryKey: postingStreakQueryKey });
  }
}
