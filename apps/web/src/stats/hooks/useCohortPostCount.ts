import { useQuery } from '@tanstack/react-query';
import { useRemoteConfig } from '@/shared/hooks/useRemoteConfig';
import { fetchCohortPostDates } from '@/stats/external/stats.api';
import { countRecognizedCohortPosts } from '@/stats/utils/cohortPostCount';

/**
 * 이번 기수(active_board_id)에 사용자가 쓴 글 중 인정되는 개수.
 * 기수 기간이 없거나 조회 전이면 undefined라서 칩을 그리지 않는다.
 */
export function useCohortPostCount(userId: string | undefined) {
  const { value: activeBoardId } = useRemoteConfig('active_board_id');

  return useQuery({
    queryKey: ['cohortPostCount', activeBoardId, userId],
    queryFn: async () => {
      if (!userId) return null;
      const dates = await fetchCohortPostDates(userId, activeBoardId);
      return dates ? countRecognizedCohortPosts(dates.createdAts, dates.range) : null;
    },
    enabled: !!userId && !!activeBoardId,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
}
