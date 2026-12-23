import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchNewsletterState, type NewsletterState, setMyNewsletterSubscription } from '@/user/external/newsletter.api';
import type { NewsletterToggleSource } from '@/user/utils/newsletter';

const newsletterStateKey = (userId: string | undefined) => ['newsletterState', userId] as const;

/** 훅을 거치지 않고 구독을 바꾼 곳(가입 폼)이 설정 토글의 캐시를 낡게 두지 않도록 부른다. */
export function invalidateNewsletterState(queryClient: QueryClient, userId: string | undefined) {
  return queryClient.invalidateQueries(newsletterStateKey(userId));
}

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
      onSettled: () => invalidateNewsletterState(queryClient, userId),
    },
  );
}
