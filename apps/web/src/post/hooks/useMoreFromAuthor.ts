import { useQuery } from '@tanstack/react-query';
import { fetchMoreFromAuthorRows } from '@/post/external/moreFromAuthor.api';
import { type MoreFromAuthorCard, selectMoreFromAuthorCards } from '@/post/utils/moreFromAuthor';
import { moreFromAuthorQueryKey } from '@/post/utils/postQueryKeys';
import { useAuth } from '@/shared/hooks/useAuth';
import { useBlockedUsers } from '@/user/hooks/useBlockedUsers';

interface UseMoreFromAuthorResult {
  cards: MoreFromAuthorCard[];
  isLoading: boolean;
}

/** 차단/해제 직후 돌아와도 이전 목록으로 차단한 작성자의 글을 보여주지 않도록 캐시를 남기지 않는다. */
const ALWAYS_REFETCH_BLOCKED_USERS = 0;

/**
 * 독자를 알 수 없으면 차단 여부를 확인할 수 없으므로 아무것도 조회하지 않고 비운다.
 * 차단 목록이 확정되기 전에는 카드를 내지 않는다. 늦게 도착한 차단 목록이 이미 그린
 * 카드를 뒤늦게 지우는 깜빡임을 막고, 차단 조회가 실패하면 숨기는 쪽으로 닫는다.
 */
export function useMoreFromAuthor(authorId: string, currentPostId: string): UseMoreFromAuthorResult {
  const { currentUser } = useAuth();
  const viewerId = currentUser?.uid;
  const blockedQuery = useBlockedUsers(viewerId, { cacheTime: ALWAYS_REFETCH_BLOCKED_USERS });
  const rowsQuery = useQuery(moreFromAuthorQueryKey(viewerId, authorId), () => fetchMoreFromAuthorRows(authorId), {
    enabled: !!viewerId,
  });

  if (!viewerId) return { cards: [], isLoading: false };

  const isLoading = rowsQuery.isLoading || blockedQuery.isInitialLoading;
  const hasError = rowsQuery.isError || blockedQuery.isError;
  if (isLoading || hasError) return { cards: [], isLoading };

  const cards = selectMoreFromAuthorCards({
    rows: rowsQuery.data ?? [],
    currentPostId,
    authorId,
    blockedUserIds: blockedQuery.data ?? [],
  });
  return { cards, isLoading: false };
}
