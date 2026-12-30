import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { inRoutesStub } from '@/test/utils/routerStub';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import PreviewBoardPage from '@/preview/components/PreviewBoardPage';
import { signInWithEmail, signOutUser } from '@/shared/auth/supabaseAuth';
import { initAnalytics } from '@/shared/lib/analytics';
import { JOIN_FUNNEL_ENTRY_STORAGE_KEY } from '@/shared/lib/joinFunnelAnalytics';
import { fakeEnv, fakePosthog, fakeStorage } from '@/test/doubles';
import {
  ONBOARDING_EMAIL,
  stubOnboardingBackend,
  type OnboardingWriteCounts,
} from '@/test/utils/onboardingAnalyticsBackend';
import { withProviders } from '@/test/utils/withProviders';
import LoginPage from './LoginPage';
import OnboardingPage from './OnboardingPage';

fakeEnv({
  PROD: true,
  VITE_POSTHOG_KEY: 'phc_test_key',
  VITE_POSTHOG_HOST: 'https://eu.i.posthog.com',
});
const posthog = fakePosthog({ capture: 'throw' });
let counts: OnboardingWriteCounts = { userPatches: 0, waitlistPosts: 0 };

beforeEach(async () => {
  counts = { userPatches: 0, waitlistPosts: 0 };
  stubOnboardingBackend(counts);
  await initAnalytics();
});

afterEach(async () => {
  await act(async () => {
    await signOutUser();
  });
});

describe('저장소와 PostHog가 모두 실패해도 로그인과 신청이 진행된다', () => {
  fakeStorage({
    get: 'throw',
    set: 'throw',
    remove: 'throw',
    keys: [JOIN_FUNNEL_ENTRY_STORAGE_KEY],
  });

  it('이메일 로그인은 login_* 이벤트 전송과 저장소 접근이 실패해도 게시판으로 이동한다', async () => {
    const user = userEvent.setup({ delay: null });
    const { Wrapper } = withProviders();
    render(
      inRoutesStub([
          { path: '/login', Component: () => <LoginPage /> },
          { path: '/boards', Component: () => <div>boards-sentinel</div> },
      ], { initialEntries: ['/login'], Wrapper }),
    );

    await screen.findByLabelText('이메일');
    await user.type(screen.getByLabelText('이메일'), ONBOARDING_EMAIL);
    await user.type(screen.getByLabelText('비밀번호'), 'pw');
    await user.click(screen.getByRole('button', { name: '이메일로 로그인' }));

    expect(await screen.findByText('boards-sentinel')).toBeInTheDocument();
    expect(posthog.sentEvents).toEqual([]);
  });

  it('온보딩 신청은 이벤트 전송과 저장소 접근이 실패해도 대기자 등록을 마친다', async () => {
    const user = userEvent.setup({ delay: null });
    const { Wrapper: PreviewWrapper } = withProviders();
    const preview = render(
      inRoutesStub([
          { path: '/preview', Component: () => <PreviewBoardPage /> },
          { path: '/join', Component: () => <div>join-sentinel</div> },
      ], { initialEntries: ['/preview?utm_source=newsletter'], Wrapper: PreviewWrapper }),
    );
    await user.click(screen.getAllByRole('button', { name: /다음 기수에 참여하기/ })[0]);
    expect(await screen.findByText('join-sentinel')).toBeInTheDocument();
    preview.unmount();

    const { Wrapper } = withProviders();
    render(
      inRoutesStub([
          { path: '/join/onboarding', Component: () => <OnboardingPage /> },
          { path: '/join/complete', Component: () => <div>join-complete-sentinel</div> },
      ], { initialEntries: ['/join/onboarding'], Wrapper }),
    );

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
