import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createRerenderableRouterStub } from '@/test/utils/routerStub';
import { beforeEach, describe, expect, it } from 'vitest';
import { initAnalytics } from '@/shared/lib/analytics';
import { useNavigate } from '@/shared/navigation';
import { fakeEnv, fakePosthog } from '@/test/doubles';
import { server } from '@/test/msw/server';
import { supabaseFallthrough } from '@/test/msw/handlers/supabaseFallthrough';
import { withProviders } from '@/test/utils/withProviders';
import JoinIntroPage from './JoinIntroPage';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';

fakeEnv({
  PROD: true,
  VITE_POSTHOG_KEY: 'phc_test_key',
  VITE_POSTHOG_HOST: 'https://eu.i.posthog.com',
});
const posthog = fakePosthog();

beforeEach(async () => {
  server.use(
    http.get(`${SUPABASE_URL}/rest/v1/app_config`, () =>
      HttpResponse.json([
        { key: 'upcoming_board_id', value: 'board-34' },
        { key: 'active_board_id', value: 'board-33' },
      ]),
    ),
    http.get(`${SUPABASE_URL}/rest/v1/boards`, () =>
      HttpResponse.json({
        id: 'board-34',
        title: '매일 글쓰기 프렌즈',
        description: '',
        first_day: '2027-01-04T00:00:00Z',
        last_day: '2027-02-01T00:00:00Z',
        cohort: 34,
        created_at: '2026-12-01T00:00:00Z',
      }),
    ),
    http.get(`${SUPABASE_URL}/rest/v1/board_waiting_users`, () => HttpResponse.json([])),
    http.get(`${SUPABASE_URL}/rest/v1/user_board_permissions`, () => HttpResponse.json([])),
    supabaseFallthrough(),
  );
  await initAnalytics();
});

function ChangeSearchButton() {
  const navigate = useNavigate();
  return (
    <button type='button' onClick={() => navigate('/join?utm_source=other')}>
      change-search
    </button>
  );
}

function renderJoin(entry: string) {
  const { Wrapper } = withProviders();
  const { buildTree: buildStubTree, advanceTick } = createRerenderableRouterStub(
    [
      {
        path: '/join',
        Component: () => (
          <>
            <JoinIntroPage />
            <ChangeSearchButton />
          </>
        ),
      },
      { path: '/login', Component: () => <div>login-sentinel</div> },
    ],
    { Wrapper },
  );
  const buildTree = () => buildStubTree([entry]);
  const rendered = render(buildTree());
  return { ...rendered, rerenderSameTree: () => {
      advanceTick();
      rendered.rerender(buildTree());
    } };
}

describe('/join 신청 퍼널 이벤트', () => {
  it('/join에 들어오면 join_viewed를 한 번만 보낸다', async () => {
    const user = userEvent.setup({ delay: null });
    const { rerenderSameTree } = renderJoin('/join?utm_source=newsletter&utm_campaign=cohort_34');

    await waitFor(() => {
      expect(posthog.sentEvents).toHaveLength(1);
    });

    rerenderSameTree();
    await user.click(screen.getByRole('button', { name: 'change-search' }));

    expect(posthog.sentEvents).toEqual([
      {
        event: 'join_viewed',
        properties: {
          source: 'join',
          is_logged_in: false,
          utm_source: 'newsletter',
          utm_campaign: 'cohort_34',
        },
      },
    ]);
  });

  it('신청 CTA를 누르면 join_cta_clicked를 한 번 보내고 로그인으로 보낸다', async () => {
    const user = userEvent.setup({ delay: null });
    renderJoin('/join');

    await waitFor(() => {
      expect(posthog.sentEvents).toHaveLength(1);
    });

    await user.click(await screen.findByRole('button', { name: /34기 시작하기/ }));

    expect(await screen.findByText('login-sentinel')).toBeInTheDocument();
    expect(sessionStorage.getItem('returnTo')).toBe('/join/form');
    expect(posthog.sentEvents).toEqual([
      {
        event: 'join_viewed',
        properties: { source: 'join', is_logged_in: false },
      },
      {
        event: 'join_cta_clicked',
        properties: { cta: 'join_intro', is_logged_in: false, cohort: 34 },
      },
    ]);
  });
});
