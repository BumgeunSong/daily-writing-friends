import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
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
const posthog = fakePosthog();

function renderOnboarding() {
  const { Wrapper } = withProviders();
  const buildTree = () => (
    <MemoryRouter initialEntries={['/join/onboarding']}>
      <Wrapper>
        <Routes>
          <Route path='/join/onboarding' element={<OnboardingPage />} />
          <Route path='/join/complete' element={<div>join-complete-sentinel</div>} />
          <Route path='/boards' element={<div>boards-sentinel</div>} />
        </Routes>
      </Wrapper>
    </MemoryRouter>
  );
  const rendered = render(buildTree());
  return { ...rendered, rerenderSameTree: () => rendered.rerender(buildTree()) };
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

describe('온보딩 신청 퍼널 이벤트', () => {
  it('폼을 보면 join_form_viewed, 제출 성공 시 join_submitted를 한 번씩 보낸다', async () => {
    const counts: OnboardingWriteCounts = { userPatches: 0, waitlistPosts: 0 };
    stubOnboardingBackend(counts);
    const user = userEvent.setup({ delay: null });
    const { rerenderSameTree } = renderOnboarding();

    await act(async () => {
      await signInWithEmail(ONBOARDING_EMAIL, 'pw');
    });
    const submitButton = await screen.findByRole('button', { name: '신청하기' });

    await waitFor(() => {
      expect(posthog.sentEvents).toHaveLength(1);
    });
    rerenderSameTree();
    expect(posthog.sentEvents).toHaveLength(1);
    await user.click(submitButton);

    expect(await screen.findByText('join-complete-sentinel')).toBeInTheDocument();
    expect(counts.waitlistPosts).toBe(1);
    expect(posthog.sentEvents).toEqual([
      { event: 'join_form_viewed', properties: { is_member: false, cohort: 34 } },
      { event: 'join_submitted', properties: { is_member: false, cohort: 34 } },
    ]);
  });

  it('제출이 실패하면 join_submitted를 보내지 않는다', async () => {
    const counts: OnboardingWriteCounts = { userPatches: 0, waitlistPosts: 0 };
    stubOnboardingBackend(counts, { waitlistStatus: 500 });
    const user = userEvent.setup({ delay: null });
    renderOnboarding();

    await act(async () => {
      await signInWithEmail(ONBOARDING_EMAIL, 'pw');
    });
    await user.click(await screen.findByRole('button', { name: '신청하기' }));

    expect(await screen.findByText(/대기자 명단.*오류/)).toBeInTheDocument();
    expect(counts.waitlistPosts).toBe(1);
    expect(posthog.sentEvents).toEqual([
      { event: 'join_form_viewed', properties: { is_member: false, cohort: 34 } },
    ]);
  });
});
