import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { inRoutesStub } from '@/test/utils/routerStub';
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
      {inRoutesStub([
          { path: '/join/form/active-user', Component: () => <JoinFormPageForActiveUser /> },
          { path: '/join/already-applied', Component: () => <div>already-applied-stub</div> },
          { path: '/boards', Component: () => <div>boards-stub</div> },
      ], { initialEntries: ['/join/form/active-user'] })}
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
