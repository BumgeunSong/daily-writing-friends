import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchNewsletterState, type NewsletterState, setMyNewsletterSubscription } from '@/user/external/newsletter.api';
import type { NewsletterToggleSource } from '@/user/utils/newsletter';

const newsletterStateKey = (userId: string | undefined) => ['newsletterState', userId] as const;

/** 설정 토글과 가입 체크박스가 같은 상태를 읽는다. */
export function useNewsletterState(userId: string | undefined) {
  return useQuery<NewsletterState>(newsletterStateKey(userId), () => fetchNewsletterState(userId as string), {
    enabled: Boolean(userId),
    staleTime: 1000 * 60,
  });
}

/** 켜거나 끈다. 성공하면 같은 키를 갱신해 두 화면이 같은 값을 본다. */
export function useSetNewsletterSubscription(userId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation(
    ({ subscribed, source }: { subscribed: boolean; source: NewsletterToggleSource }) =>
      setMyNewsletterSubscription(subscribed, source),
    {
      onSuccess: (status) => {
        queryClient.setQueryData<NewsletterState>(newsletterStateKey(userId), (prev) =>
          prev ? { ...prev, status } : prev,
        );
      },
      onSettled: () => queryClient.invalidateQueries(newsletterStateKey(userId)),
    },
  );
}
