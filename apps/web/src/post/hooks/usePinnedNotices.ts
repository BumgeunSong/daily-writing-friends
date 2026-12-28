import { useQuery } from '@tanstack/react-query';
import { fetchPinnedNotices } from '@/post/external/post.api';
import { FEED_STALE_TIME_MS } from '@/post/hooks/useRecentPosts';
import { useAuth } from '@/shared/hooks/useAuth';

/** 게시판에 pin된 공지 목록의 queryKey. 'posts' 접두사라 게시판 새로고침 시 함께 무효화된다. */
export function buildPinnedNoticesQueryKey(boardId: string) {
  return ['posts', boardId, 'pinnedNotices'] as const;
}

/** 게시판 목록 맨 위에 보이는 pin된 공지 (최신 pin이 위, 상한 없음). */
export const usePinnedNotices = (boardId: string) => {
  const { currentUser } = useAuth();
  return useQuery(buildPinnedNoticesQueryKey(boardId), () => fetchPinnedNotices(boardId), {
    enabled: !!boardId && !!currentUser?.uid,
    meta: { errorContext: 'Loading pinned notices', feature: 'board-view', boardId },
    staleTime: FEED_STALE_TIME_MS,
    cacheTime: 1000 * 60 * 5,
    refetchOnWindowFocus: true,
  });
};
