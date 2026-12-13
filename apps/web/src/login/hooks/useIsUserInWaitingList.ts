import { useUpcomingBoard } from '@/login/hooks/useUpcomingBoard';
import { isUserWaitlisted } from '@/login/utils/joinRouting';
import { useAuth } from '@/shared/hooks/useAuth';

export function useIsUserInWaitingList() {
  const { currentUser } = useAuth();
  const { data: upcomingBoard, isLoading, isError, refetch } = useUpcomingBoard();

  return {
    isInWaitingList: isUserWaitlisted(upcomingBoard?.waitingUsersIds, currentUser?.uid),
    isLoading,
    isError,
    refetch,
  };
}
