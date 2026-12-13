import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import JoinFormPageForActiveUser from './JoinFormPageForActiveUser';

const mocks = vi.hoisted(() => ({ isInWaitingList: false }));

vi.mock('@/shared/hooks/useAuth', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' } }),
}));
vi.mock('@/user/hooks/useUserNickname', () => ({
  useUserNickname: () => ({ nickname: '닉네임' }),
}));
vi.mock('@/login/hooks/useUpcomingBoard', () => ({
  UPCOMING_BOARD_QUERY_KEY: ['upcomingBoard'],
  useUpcomingBoard: () => ({ data: { id: 'b1', cohort: 12 }, isLoading: false }),
}));
vi.mock('@/login/hooks/useIsUserInWaitingList', () => ({
  useIsUserInWaitingList: () => ({ isInWaitingList: mocks.isInWaitingList, isLoading: false }),
}));
vi.mock('./JoinFormCardForActiveUser', () => ({
  default: () => <div>join-form-card-stub</div>,
}));
vi.mock('@/board/utils/boardUtils', () => ({ addUserToBoardWaitingList: vi.fn() }));
vi.mock('@/shared/utils/reviewUtils', () => ({ addReviewToBoard: vi.fn() }));

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/join/form/active-user']}>
        <Routes>
          <Route path="/join/form/active-user" element={<JoinFormPageForActiveUser />} />
          <Route path="/join/already-applied" element={<div>already-applied-stub</div>} />
          <Route path="/boards" element={<div>boards-stub</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('JoinFormPageForActiveUser 대기자 가드', () => {
  beforeEach(() => {
    mocks.isInWaitingList = false;
  });

  it('이미 대기자면 게시판이 아니라 안내 페이지로 보낸다', () => {
    mocks.isInWaitingList = true;
    renderPage();
    expect(screen.getByText('already-applied-stub')).toBeInTheDocument();
    expect(screen.queryByText('boards-stub')).not.toBeInTheDocument();
  });

  it('대기자가 아니면 신청 폼을 보여 준다', () => {
    renderPage();
    expect(screen.getByText('join-form-card-stub')).toBeInTheDocument();
  });
});
