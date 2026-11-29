import { useQuery } from '@tanstack/react-query';
import { fetchMoreFromAuthorRows } from '@/post/external/moreFromAuthor.api';
import { type MoreFromAuthorCard, selectMoreFromAuthorCards } from '@/post/utils/moreFromAuthor';
import { useAuth } from '@/shared/hooks/useAuth';
import { useBlockedByUsers } from '@/user/hooks/useBlockedByUsers';
import { useBlockedUsers } from '@/user/hooks/useBlockedUsers';

/** 결과가 독자의 보드 접근 권한에 따라 달라지므로 독자별로 캐시를 나눈다. */
export const moreFromAuthorQueryKey = (viewerId: string | undefined, authorId: string) =>
  ['moreFromAuthor', viewerId, authorId] as const;

interface UseMoreFromAuthorResult {
  cards: MoreFromAuthorCard[];
  isLoading: boolean;
}

/**
 * 차단 목록이 확정되기 전에는 카드를 내지 않는다. 늦게 도착한 차단 목록이 이미 그린
 * 카드를 뒤늦게 지우는 깜빡임을 막고, 차단 조회가 실패하면 숨기는 쪽으로 닫는다.
 */
export function useMoreFromAuthor(authorId: string, currentPostId: string): UseMoreFromAuthorResult {
  const { currentUser } = useAuth();
  const blockedByQuery = useBlockedByUsers(currentUser?.uid);
  const blockedQuery = useBlockedUsers(currentUser?.uid);
  const rowsQuery = useQuery(moreFromAuthorQueryKey(currentUser?.uid, authorId), () => fetchMoreFromAuthorRows(authorId));

  const isLoading = rowsQuery.isLoading || blockedByQuery.isInitialLoading || blockedQuery.isInitialLoading;
  const hasError = rowsQuery.isError || blockedByQuery.isError || blockedQuery.isError;
  if (isLoading || hasError) return { cards: [], isLoading };

  const cards = selectMoreFromAuthorCards({
    rows: rowsQuery.data ?? [],
    currentPostId,
    authorId,
    blockedAuthorIds: [...(blockedByQuery.data ?? []), ...(blockedQuery.data ?? [])],
  });
  return { cards, isLoading: false };
}
