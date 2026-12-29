import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRerenderableRouterStub } from '@/test/utils/routerStub';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Board } from '@/board/model/Board';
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
  const { Wrapper, queryClient } = withProviders();
  const { buildTree: buildStubTree, advanceTick } = createRerenderableRouterStub(
    [
      { path: '/join/onboarding', Component: () => <OnboardingPage /> },
      { path: '/join/complete', Component: () => <div>join-complete-sentinel</div> },
      { path: '/boards', Component: () => <div>boards-sentinel</div> },
    ],
    { Wrapper },
  );
  const buildTree = () => buildStubTree(['/join/onboarding']);
  const rendered = render(buildTree());
  return {
    ...rendered,
    queryClient,
    rerenderSameTree: () => {
      advanceTick();
      rendered.rerender(buildTree());
    },
  };
}

function formOf(button: HTMLButtonElement): HTMLFormElement {
  if (!button.form) throw new Error('제출 버튼에 연결된 폼이 없다');
  return button.form;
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

  it('폼이 보인 뒤 기수 정보가 바뀌어도 join_form_viewed를 다시 보내지 않는다', async () => {
    const counts: OnboardingWriteCounts = { userPatches: 0, waitlistPosts: 0 };
    stubOnboardingBackend(counts);
    const { queryClient, rerenderSameTree } = renderOnboarding();

    await act(async () => {
      await signInWithEmail(ONBOARDING_EMAIL, 'pw');
    });
    await screen.findByRole('button', { name: '신청하기' });
    await waitFor(() => {
      expect(posthog.sentEvents).toHaveLength(1);
    });

    await act(async () => {
      const [upcoming] = queryClient.getQueryCache().findAll({ queryKey: ['upcomingBoard'] });
      if (!upcoming) throw new Error('upcomingBoard 쿼리가 캐시에 없다');
      const board = queryClient.getQueryData<Board | null>(upcoming.queryKey);
      if (!board) throw new Error('upcomingBoard 데이터가 없다');
      queryClient.setQueryData(upcoming.queryKey, { ...board, cohort: 35 });
    });
    rerenderSameTree();

    expect(posthog.sentEvents).toEqual([
      { event: 'join_form_viewed', properties: { is_member: false, cohort: 34 } },
    ]);
  });

  it('제출을 연달아 두 번 보내도 join_submitted를 한 번만 보낸다', async () => {
    const counts: OnboardingWriteCounts = { userPatches: 0, waitlistPosts: 0 };
    stubOnboardingBackend(counts);
    renderOnboarding();

    await act(async () => {
      await signInWithEmail(ONBOARDING_EMAIL, 'pw');
    });
    await screen.findByRole('button', { name: '신청하기' });
    await waitFor(() => {
      expect(posthog.sentEvents).toHaveLength(1);
    });

    const form = formOf(screen.getByRole<HTMLButtonElement>('button', { name: '신청하기' }));
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(await screen.findByText('join-complete-sentinel')).toBeInTheDocument();
    expect(posthog.sentEvents.filter((event) => event.event === 'join_submitted')).toHaveLength(1);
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
