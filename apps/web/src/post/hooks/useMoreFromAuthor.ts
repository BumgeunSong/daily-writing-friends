import { useQuery } from '@tanstack/react-query';
import { fetchMoreFromAuthorRows } from '@/post/external/moreFromAuthor.api';
import { type MoreFromAuthorCard, selectMoreFromAuthorCards } from '@/post/utils/moreFromAuthor';
import { useAuth } from '@/shared/hooks/useAuth';
import { useBlockedByUsers } from '@/user/hooks/useBlockedByUsers';

export const moreFromAuthorQueryKey = (authorId: string) => ['moreFromAuthor', authorId] as const;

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
  const blockedQuery = useBlockedByUsers(currentUser?.uid);
  const rowsQuery = useQuery(moreFromAuthorQueryKey(authorId), () => fetchMoreFromAuthorRows(authorId));

  const isLoading = rowsQuery.isLoading || blockedQuery.isInitialLoading;
  if (isLoading || rowsQuery.isError || blockedQuery.isError) return { cards: [], isLoading };

  const cards = selectMoreFromAuthorCards({
    rows: rowsQuery.data ?? [],
    currentPostId,
    authorId,
    blockedByUsers: blockedQuery.data ?? [],
  });
  return { cards, isLoading: false };
}
