import { useQuery } from '@tanstack/react-query';
import { getBlockedUsers } from '@/user/external/user.api';

interface UseBlockedUsersOptions {
  /** 차단/해제 화면이 이 캐시를 갱신하지 않으므로, 최신이어야 하는 곳은 0을 넘겨 다시 쓸 때마다 새로 받는다. */
  cacheTime?: number;
}

/** 내가 차단한 사용자 id 목록. */
export function useBlockedUsers(userId: string | undefined, { cacheTime }: UseBlockedUsersOptions = {}) {
  return useQuery({
    queryKey: ['blockedUsers', userId],
    queryFn: () => (userId ? getBlockedUsers(userId) : []),
    enabled: !!userId,
    cacheTime,
  });
}
