import { userBoardsQueryKey } from '@/shared/lib/userBoardsQueryKey';
import { fetchBoardsWithUserPermissions } from '@/board/utils/boardUtils';

/**
 * "내가 접근할 수 있는 게시판" 쿼리의 공용 옵션. 게시판 목록 페이지와 `/boards` 진입이
 * 같은 캐시를 읽으므로 키와 신선도 규칙을 한 곳에 둔다.
 */
export const userBoardsQueryOptions = (uid: string | null | undefined) => ({
  queryKey: userBoardsQueryKey(uid),
  queryFn: () => fetchBoardsWithUserPermissions(uid as string),
  enabled: !!uid,
  staleTime: 1000 * 60 * 5,
  cacheTime: 1000 * 60 * 30,
});
