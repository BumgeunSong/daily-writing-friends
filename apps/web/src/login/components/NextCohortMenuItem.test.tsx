import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextCohortMenuItem } from './NextCohortMenuItem';

const mocks = vi.hoisted(() => ({
  isInWaitingList: false,
  board: null as null | { cohort?: number },
}));

vi.mock('@/login/hooks/useIsUserInWaitingList', () => ({
  useIsUserInWaitingList: () => ({ isInWaitingList: mocks.isInWaitingList }),
}));
vi.mock('@/login/hooks/useUpcomingBoard', () => ({
  useUpcomingBoard: () => ({ data: mocks.board }),
}));

function renderItem() {
  const user = userEvent.setup({ delay: null });
  render(
    <MemoryRouter initialEntries={['/user/settings']}>
      <Routes>
        <Route path="/user/settings" element={<NextCohortMenuItem />} />
        <Route path="/join/form" element={<div>join-form-stub</div>} />
      </Routes>
    </MemoryRouter>,
  );
  return user;
}

describe('NextCohortMenuItem', () => {
  beforeEach(() => {
    mocks.isInWaitingList = false;
    mocks.board = { cohort: 12 };
  });

  it('신청 전에는 뱃지 없이 N기 신청하기만 보인다', () => {
    renderItem();
    expect(screen.getByRole('button', { name: '12기 신청하기' })).toBeInTheDocument();
    expect(screen.queryByText('이미 신청함')).not.toBeInTheDocument();
  });

  it('신청한 사람에게는 이미 신청함 뱃지가 보인다', () => {
    mocks.isInWaitingList = true;
    renderItem();
    expect(screen.getByText('이미 신청함')).toBeInTheDocument();
  });

  it('다음 기수 정보가 없으면 기존 문구로 폴백한다', () => {
    mocks.board = null;
    renderItem();
    expect(screen.getByRole('button', { name: '다음 기수 신청하기' })).toBeInTheDocument();
  });

  it('누르면 신청 진입점으로 이동한다', async () => {
    const user = renderItem();
    await user.click(screen.getByRole('button', { name: '12기 신청하기' }));
    expect(screen.getByText('join-form-stub')).toBeInTheDocument();
  });
});
