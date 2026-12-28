import { StrictMode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { initAnalytics } from '@/shared/lib/analytics';
import { fakeEnv, fakePosthog } from '@/test/doubles';
import { supabaseFallthrough } from '@/test/msw/handlers/supabaseFallthrough';
import { server } from '@/test/msw/server';
import { withProviders } from '@/test/utils/withProviders';

import JoinFormPageForActiveUser from './JoinFormPageForActiveUser';

const ALICE = { uid: 'alice', email: 'alice@test.local', displayName: 'Alice', photoURL: null };

fakeEnv({
  PROD: true,
  VITE_POSTHOG_KEY: 'phc_test_key',
  VITE_POSTHOG_HOST: 'https://eu.i.posthog.com',
});
const posthog = fakePosthog();

beforeEach(async () => {
  await initAnalytics();
});

vi.mock('@/shared/hooks/useAuth', async () => {
  const actual = await vi.importActual('@/shared/hooks/useAuth');
  return {
    ...actual,
    useAuth: () => ({
      authState: { status: 'signedIn', user: ALICE },
      currentUser: ALICE,
      verifiedUser: ALICE,
      loading: false,
    }),
    AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  };
});
vi.mock('@/user/hooks/useUserNickname', () => ({
  useUserNickname: () => ({ nickname: '앨리스' }),
}));
// 이미 대기자이지만 화면의 명단 캐시는 낡아서 폼이 그대로 보이는 상황이다.
vi.mock('@/login/hooks/useUpcomingBoard', () => ({
  UPCOMING_BOARD_QUERY_KEY: ['upcomingBoard'],
  useUpcomingBoard: () => ({ data: { id: 'b1', cohort: 12 }, isLoading: false }),
}));
vi.mock('@/login/hooks/useIsUserInWaitingList', () => ({
  useIsUserInWaitingList: () => ({ isInWaitingList: false, isLoading: false }),
}));

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';

interface WaitingRow {
  id: string;
  board_id: string;
  user_id: string;
}

/**
 * board_waiting_users를 흉내 내는 메모리 테이블.
 * PK(id)는 매번 새로 생기고 UNIQUE(board_id, user_id)만 중복을 막는다.
 * PostgREST처럼 on_conflict와 ignore-duplicates 선호가 함께 오면 중복을 조용히 넘긴다.
 */
function waitingUsersTable(seed: WaitingRow[]) {
  const rows = [...seed];
  let nextId = 1;

  server.use(
    http.get(`${SUPABASE_URL}/rest/v1/board_waiting_users`, () => HttpResponse.json(rows)),
    http.post(`${SUPABASE_URL}/rest/v1/board_waiting_users`, async ({ request }) => {
      const body = (await request.json()) as { board_id: string; user_id: string };
      const url = new URL(request.url);
      const ignoresDuplicates =
        url.searchParams.get('on_conflict') === 'board_id,user_id' &&
        (request.headers.get('Prefer') ?? '').includes('resolution=ignore-duplicates');
      const exists = rows.some((r) => r.board_id === body.board_id && r.user_id === body.user_id);
      if (exists && !ignoresDuplicates) {
        return HttpResponse.json(
          {
            code: '23505',
            details: null,
            hint: null,
            message:
              'duplicate key value violates unique constraint "board_waiting_users_board_id_user_id_key"',
          },
          { status: 409 },
        );
      }
      if (!exists) rows.push({ id: `w${nextId++}`, ...body });
      return new HttpResponse(null, { status: 201 });
    }),
    http.post(`${SUPABASE_URL}/rest/v1/reviews`, () => new HttpResponse(null, { status: 201 })),
    supabaseFallthrough(),
  );

  return rows;
}

function formOf(button: HTMLButtonElement): HTMLFormElement {
  if (!button.form) throw new Error('제출 버튼에 연결된 폼이 없다');
  return button.form;
}

function renderJoinForm() {
  const { Wrapper } = withProviders();
  render(
    <StrictMode>
      <MemoryRouter initialEntries={['/join/form/active-user']}>
        <Wrapper>
          <Routes>
            <Route path="/join/form/active-user" element={<JoinFormPageForActiveUser />} />
            <Route path="/join/complete" element={<div>신청 완료 화면</div>} />
          </Routes>
        </Wrapper>
      </MemoryRouter>
    </StrictMode>,
  );
}

async function submitJoinForm() {
  renderJoinForm();
  const user = userEvent.setup({ delay: null });
  await user.click(await screen.findByRole('button', { name: '제출하기' }));
}

describe('다음 기수 신청 폼 제출', { timeout: 20000 }, () => {
  it('처음 신청하면 신청 완료 화면을 보고 대기자 명단에 한 번 기록된다', async () => {
    const waiting = waitingUsersTable([]);

    await submitJoinForm();

    expect(await screen.findByText('신청 완료 화면')).toBeInTheDocument();
    expect(waiting.filter((r) => r.user_id === 'alice')).toHaveLength(1);
    expect(posthog.sentEvents).toEqual([
      { event: 'join_form_viewed', properties: { is_member: true, cohort: 12 } },
      { event: 'join_submitted', properties: { is_member: true, cohort: 12 } },
    ]);
  });

  it('제출을 연달아 두 번 보내도 join_submitted를 한 번만 보낸다', async () => {
    waitingUsersTable([]);
    renderJoinForm();

    await screen.findByRole('button', { name: '제출하기' });
    const form = formOf(screen.getByRole<HTMLButtonElement>('button', { name: '제출하기' }));
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(await screen.findByText('신청 완료 화면')).toBeInTheDocument();
    expect(posthog.sentEvents.filter((event) => event.event === 'join_submitted')).toHaveLength(1);
  });

  it('이미 대기자인 사용자가 다시 제출해도 오류 없이 신청 완료 화면을 보고 기록은 하나만 남는다', async () => {
    const waiting = waitingUsersTable([{ id: 'w0', board_id: 'b1', user_id: 'alice' }]);

    await submitJoinForm();

    expect(await screen.findByText('신청 완료 화면')).toBeInTheDocument();
    expect(screen.queryByText('대기자 명단에 추가하는 중 오류가 발생했습니다.')).not.toBeInTheDocument();
    expect(waiting.filter((r) => r.user_id === 'alice')).toHaveLength(1);
  });
});
