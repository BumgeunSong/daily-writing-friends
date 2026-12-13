import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import JoinAlreadyAppliedPage from './JoinAlreadyAppliedPage';

const waitingList = vi.hoisted(() => ({
  state: {
    isInWaitingList: false,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  },
}));
const upcomingBoard = vi.hoisted(() => ({
  data: null as null | { cohort?: number; firstDay?: { toDate: () => Date } },
}));

vi.mock('@/login/hooks/useIsUserInWaitingList', () => ({
  useIsUserInWaitingList: () => waitingList.state,
}));
vi.mock('@/login/hooks/useUpcomingBoard', () => ({
  useUpcomingBoard: () => ({ data: upcomingBoard.data }),
}));

function renderPage() {
  const user = userEvent.setup({ delay: null });
  render(
    <MemoryRouter initialEntries={['/join/already-applied']}>
      <Routes>
        <Route path="/join/already-applied" element={<JoinAlreadyAppliedPage />} />
        <Route path="/join/form" element={<div>join-form-stub</div>} />
        <Route path="/boards" element={<div>boards-stub</div>} />
      </Routes>
    </MemoryRouter>,
  );
  return user;
}

describe('JoinAlreadyAppliedPage', () => {
  beforeEach(() => {
    waitingList.state = {
      isInWaitingList: true,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    };
    upcomingBoard.data = { cohort: 12 };
  });

  it('대기자에게 N기 신청 안내를 보여 준다', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: '12기에 이미 신청하셨어요' })).toBeInTheDocument();
  });

  it('시작일이 있으면 칩을 보여 주고 없으면 숨긴다', () => {
    upcomingBoard.data = { cohort: 12, firstDay: { toDate: () => new Date('2026-06-30T15:00:00Z') } };
    const { unmount } = render(
      <MemoryRouter>
        <JoinAlreadyAppliedPage />
      </MemoryRouter>,
    );
    expect(screen.getByText('7월 1일 수요일에 시작해요')).toBeInTheDocument();
    unmount();

    upcomingBoard.data = { cohort: 12 };
    render(
      <MemoryRouter>
        <JoinAlreadyAppliedPage />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/에 시작해요/)).not.toBeInTheDocument();
  });

  it('게시판으로 돌아가기 버튼은 /boards로 이동한다', async () => {
    const user = renderPage();
    await user.click(screen.getByRole('button', { name: '게시판으로 돌아가기' }));
    expect(screen.getByText('boards-stub')).toBeInTheDocument();
  });

  it('대기자가 아니면 신청 폼 진입점으로 보낸다', () => {
    waitingList.state.isInWaitingList = false;
    renderPage();
    expect(screen.getByText('join-form-stub')).toBeInTheDocument();
  });

  it('조회 중에는 신청 폼으로 보내지 않고 스켈레톤을 보여 준다', () => {
    waitingList.state = { ...waitingList.state, isInWaitingList: false, isLoading: true };
    const { container } = render(
      <MemoryRouter initialEntries={['/join/already-applied']}>
        <Routes>
          <Route path="/join/already-applied" element={<JoinAlreadyAppliedPage />} />
          <Route path="/join/form" element={<div>join-form-stub</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByText('join-form-stub')).not.toBeInTheDocument();
  });

  it('조회 실패 시 신청 폼으로 보내지 않고 오류 안내와 다시 시도 버튼을 보여 준다', async () => {
    waitingList.state = { ...waitingList.state, isInWaitingList: false, isError: true };
    const user = renderPage();
    expect(screen.getByText('신청 정보를 불러오지 못했어요')).toBeInTheDocument();
    expect(screen.queryByText('join-form-stub')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(waitingList.state.refetch).toHaveBeenCalledTimes(1);
  });
});
