import { Defect } from '@/shared/model/Defect';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchPendingEmailChange, sendEmailChangeCommand, type EmailChangeCommand } from '@/user/external/newsletterEmail.api';
import { invalidateNewsletterState } from '@/user/hooks/useNewsletterSubscription';

function requireUserId(userId: string | undefined): string {
  if (!userId) throw new Defect('userId is required while the query is enabled');
  return userId;
}

const pendingKey = (userId: string | undefined) => ['newsletterEmailChange', userId] as const;

/** 확인 메일을 기다리는 새 주소. 없으면 null. */
export function usePendingEmailChange(userId: string | undefined) {
  return useQuery<string | null>(pendingKey(userId), () => fetchPendingEmailChange(requireUserId(userId)), {
    enabled: Boolean(userId),
    staleTime: 1000 * 30,
  });
}

/** 요청, 다시 보내기, 취소가 같은 대기 상태를 읽는 두 화면(이 페이지와 설정 행)을 함께 갱신한다. */
export function useEmailChangeCommand(userId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation((command: EmailChangeCommand) => sendEmailChangeCommand(command), {
    onSettled: () => {
      void queryClient.invalidateQueries(pendingKey(userId));
      void invalidateNewsletterState(queryClient, userId);
    },
  });
}
