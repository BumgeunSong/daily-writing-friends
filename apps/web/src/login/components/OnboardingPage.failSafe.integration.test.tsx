import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { inRoutesStub } from '@/test/utils/routerStub';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { signInWithEmail, signOutUser } from '@/shared/auth/supabaseAuth';
import { initAnalytics } from '@/shared/lib/analytics';
import { fakeEnv, fakePosthog } from '@/test/doubles';
import {
  ONBOARDING_EMAIL,
  stubOnboardingBackend,
  type OnboardingWriteCounts,
} from '@/test/utils/onboardingAnalyticsBackend';
import { withProviders } from '@/test/utils/withProviders';
import OnboardingPage from './OnboardingPage';

fakeEnv({
  PROD: true,
  VITE_POSTHOG_KEY: 'phc_test_key',
  VITE_POSTHOG_HOST: 'https://eu.i.posthog.com',
});
const posthog = fakePosthog({ capture: 'throw' });

function renderOnboarding() {
  const { Wrapper } = withProviders();
  return render(
    inRoutesStub([
        { path: '/join/onboarding', Component: () => <OnboardingPage /> },
        { path: '/join/complete', Component: () => <div>join-complete-sentinel</div> },
        { path: '/boards', Component: () => <div>boards-sentinel</div> },
    ], { initialEntries: ['/join/onboarding'], Wrapper }),
  );
}

beforeEach(async () => {
  await initAnalytics();
});

afterEach(async () => {
  await act(async () => {
    await signOutUser();
  });
  window.localStorage.clear();
});

describe('PostHog capture가 던져도 신청이 진행된다', () => {
  it('이벤트 전송이 실패해도 대기자 등록을 마치고 완료 화면으로 이동한다', async () => {
    const counts: OnboardingWriteCounts = { userPatches: 0, waitlistPosts: 0 };
    stubOnboardingBackend(counts);
    const user = userEvent.setup({ delay: null });
    renderOnboarding();

    await act(async () => {
      await signInWithEmail(ONBOARDING_EMAIL, 'pw');
    });
    const submitButton = await screen.findByRole('button', { name: '신청하기' });
    await user.click(submitButton);

    expect(await screen.findByText('join-complete-sentinel')).toBeInTheDocument();
    expect(counts.waitlistPosts).toBe(1);
    expect(posthog.sentEvents).toEqual([]);
  });
});
