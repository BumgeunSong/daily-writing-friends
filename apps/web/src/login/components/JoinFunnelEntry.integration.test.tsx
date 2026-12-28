import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import PreviewBoardPage from '@/preview/components/PreviewBoardPage';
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

function renderPreview(entry: string) {
  const { Wrapper } = withProviders();
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Wrapper>
        <Routes>
          <Route path='/preview' element={<PreviewBoardPage />} />
          <Route path='/join' element={<div>join-sentinel</div>} />
        </Routes>
      </Wrapper>
    </MemoryRouter>,
  );
}

function renderOnboarding() {
  const { Wrapper } = withProviders();
  return render(
    <MemoryRouter initialEntries={['/join/onboarding']}>
      <Wrapper>
        <Routes>
          <Route path='/join/onboarding' element={<OnboardingPage />} />
          <Route path='/join/complete' element={<div>join-complete-sentinel</div>} />
        </Routes>
      </Wrapper>
    </MemoryRouter>,
  );
}

beforeEach(async () => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  await initAnalytics();
});

afterEach(async () => {
  await act(async () => {
    await signOutUser();
  });
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('진입 경로가 OAuth 리다이렉트를 넘어 신청까지 이어진다', () => {
  it('/preview에서 시작한 방문자의 join_submitted에 entry_source=preview와 첫 CTA·UTM이 붙는다', async () => {
    const counts: OnboardingWriteCounts = { userPatches: 0, waitlistPosts: 0 };
    stubOnboardingBackend(counts);
    const user = userEvent.setup({ delay: null });

    const preview = renderPreview(
      '/preview?utm_source=newsletter&utm_medium=email&utm_campaign=cohort_34',
    );
    await waitFor(() => {
      expect(posthog.sentEvents).toEqual([
        {
          event: 'join_viewed',
          properties: {
            source: 'preview',
            is_logged_in: false,
            utm_source: 'newsletter',
            utm_medium: 'email',
            utm_campaign: 'cohort_34',
          },
        },
      ]);
    });
    await user.click(screen.getAllByRole('button', { name: /다음 기수에 참여하기/ })[0]);
    expect(await screen.findByText('join-sentinel')).toBeInTheDocument();
    preview.unmount();

    renderOnboarding();
    await act(async () => {
      await signInWithEmail(ONBOARDING_EMAIL, 'pw');
    });
    const submitButton = await screen.findByRole('button', { name: '신청하기' });
    await user.click(submitButton);

    expect(await screen.findByText('join-complete-sentinel')).toBeInTheDocument();
    expect(counts.waitlistPosts).toBe(1);
    expect(posthog.sentEvents).toEqual([
      {
        event: 'join_viewed',
        properties: {
          source: 'preview',
          is_logged_in: false,
          utm_source: 'newsletter',
          utm_medium: 'email',
          utm_campaign: 'cohort_34',
        },
      },
      { event: 'join_cta_clicked', properties: { cta: 'preview_join', is_logged_in: false } },
      {
        event: 'join_form_viewed',
        properties: {
          is_member: false,
          cohort: 34,
          entry_source: 'preview',
          entry_cta: 'preview_join',
          utm_source: 'newsletter',
          utm_medium: 'email',
          utm_campaign: 'cohort_34',
        },
      },
      {
        event: 'join_submitted',
        properties: {
          is_member: false,
          cohort: 34,
          entry_source: 'preview',
          entry_cta: 'preview_join',
          utm_source: 'newsletter',
          utm_medium: 'email',
          utm_campaign: 'cohort_34',
        },
      },
    ]);
  });
});
