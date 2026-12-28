import { useQuery } from '@tanstack/react-query';
import { getBlockedByUsers } from '@/user/external/user.api';
import { blockedByUsersQueryKey } from '@/user/utils/userQueryKeys';

export function useBlockedByUsers(userId: string | undefined) {
  return useQuery({
    queryKey: blockedByUsersQueryKey(userId),
    queryFn: () => getBlockedByUsers(userId!),
    enabled: !!userId,
    staleTime: 2 * 60 * 1000,
    cacheTime: 10 * 60 * 1000,
  });
}
