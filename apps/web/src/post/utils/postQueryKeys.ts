/**
 * Shared cache-key builder for post queries.
 *
 * All writers (seed, prefetch, loader ensureQueryData, mutations) and readers
 * (useQuery in PostDetailPage/PostEditPage) MUST use this to prevent silent
 * cache-key drift that would defeat the warm-cache navigation optimization.
 */
export const postQueryKey = (boardId: string, postId: string) =>
  ['post', boardId, postId] as const;

export const MORE_FROM_AUTHOR_QUERY_ROOT = ['moreFromAuthor'] as const;

/** 더보기 목록은 독자의 보드 접근 권한에 따라 달라지므로 독자별, 작성자별로 캐시를 나눈다. */
export const moreFromAuthorQueryKey = (viewerId: string | undefined, authorId: string) =>
  [...MORE_FROM_AUTHOR_QUERY_ROOT, viewerId, authorId] as const;
