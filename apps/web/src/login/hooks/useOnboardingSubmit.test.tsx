import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@/shared/hooks/useAuth';
import { useOnboardingSubmit } from './useOnboardingSubmit';

const setMyNewsletterSubscription = vi.fn();
const toastError = vi.fn();

vi.mock('@/shared/navigation', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/board/utils/boardUtils', () => ({ addUserToBoardWaitingList: vi.fn().mockResolvedValue(true) }));
vi.mock('@/user/external/user.api', () => ({
  createUserIfNotExists: vi.fn().mockResolvedValue(undefined),
  updateUser: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/user/external/newsletter.api', () => ({
  setMyNewsletterSubscription: (...args: unknown[]) => setMyNewsletterSubscription(...args),
}));
vi.mock('sonner', () => ({ toast: { error: (...args: unknown[]) => toastError(...args) } }));

const USER = { uid: 'u1' } as AuthUser;
const STATE_KEY = ['newsletterState', 'u1'];
const values = { realName: '홍길동', nickname: '길동', referrer: '', newsletter: true };

function setup() {
  const queryClient = new QueryClient();
  queryClient.setQueryData(STATE_KEY, { hasEmail: true, status: 'none' });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => useOnboardingSubmit({ currentUser: USER, upcomingBoardId: null, upcomingCohort: null, prefillError: null }),
    { wrapper },
  );
  return { queryClient, submit: (v: typeof values) => act(() => result.current.onSubmit(v)) };
}

describe('useOnboardingSubmit 뉴스레터 구독', () => {
  beforeEach(() => {
    setMyNewsletterSubscription.mockReset();
    toastError.mockReset();
  });

  it('체크하고 신청하면 구독하고 설정 토글이 읽는 캐시를 무효화한다', async () => {
    setMyNewsletterSubscription.mockResolvedValue('subscribed');
    const { queryClient, submit } = setup();
    await submit(values);
    expect(setMyNewsletterSubscription).toHaveBeenCalledWith(true, 'signup_form');
    expect(queryClient.getQueryState(STATE_KEY)?.isInvalidated).toBe(true);
  });

  it('체크하지 않으면 구독도 무효화도 하지 않는다', async () => {
    const { queryClient, submit } = setup();
    await submit({ ...values, newsletter: false });
    expect(setMyNewsletterSubscription).not.toHaveBeenCalled();
    expect(queryClient.getQueryState(STATE_KEY)?.isInvalidated).toBe(false);
  });

  it('구독이 실패해도 신청은 끝나고 알림만 보인다', async () => {
    setMyNewsletterSubscription.mockRejectedValue(new Error('boom'));
    const { submit } = setup();
    await submit(values);
    expect(toastError).toHaveBeenCalledTimes(1);
  });
});
