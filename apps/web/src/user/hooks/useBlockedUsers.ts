import { useQuery } from '@tanstack/react-query';
import { getBlockedUsers } from '@/user/external/user.api';

/** 내가 차단한 사용자 id 목록. 차단/해제 직후 값이 어긋나지 않도록 쓰는 동안만 캐시하고, 다시 쓸 때는 항상 새로 받는다. */
export function useBlockedUsers(userId: string | undefined) {
  return useQuery({
    queryKey: ['blockedUsers', userId],
    queryFn: () => getBlockedUsers(userId!),
    enabled: !!userId,
    cacheTime: 0,
  });
}
