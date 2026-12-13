import { useQuery } from '@tanstack/react-query';
import { useRemoteConfig } from '@/shared/hooks/useRemoteConfig';
import { fetchCohortPostDates } from '@/stats/external/stats.api';
import { type CohortChipState, countRecognizedCohortPosts, toCohortChipState } from '@/stats/utils/cohortPostCount';
import { cohortPostCountQueryKey } from '@/stats/utils/statsQueryKeys';

/**
 * 이번 기수(active_board_id)에 사용자가 쓴 글 중 인정되는 개수.
 * 조회 실패와 기수 기간 없음은 칩을 숨긴다. 칩은 보조 정보라 에러 UI로 카드 목록을 방해하지 않는 것이 의도다.
 */
export function useCohortPostCount(userId: string | undefined): CohortChipState {
  const { value: activeBoardId } = useRemoteConfig('active_board_id');

  const query = useQuery({
    queryKey: cohortPostCountQueryKey(activeBoardId, userId),
    queryFn: async () => {
      if (!userId) return null;
      const dates = await fetchCohortPostDates(userId, activeBoardId);
      return dates ? countRecognizedCohortPosts(dates.createdAts, dates.range) : null;
    },
    enabled: !!userId && !!activeBoardId,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  return toCohortChipState(query);
}
