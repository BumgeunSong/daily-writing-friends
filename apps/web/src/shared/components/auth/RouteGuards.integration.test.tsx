import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RootRedirect } from './RootRedirect';
import { PrivateRoutes } from './RouteGuards';
import type { AuthState } from '@/shared/auth/authState';

const authMock = vi.hoisted(() => ({
  value: { authState: { status: 'checking' }, currentUser: null, loading: true } as {
    authState: AuthState;
    currentUser: null;
    loading: boolean;
  },
}));

vi.mock('@/shared/hooks/useAuth', () => ({ useAuth: () => authMock.value }));
vi.mock('@/login/hooks/useIsCurrentUserActive', () => ({
  useIsCurrentUserActive: () => ({ isCurrentUserActive: false, isLoading: false }),
}));
vi.mock('@/login/hooks/useIsUserInWaitingList', () => ({
  useIsUserInWaitingList: () => ({ isInWaitingList: false, isLoading: false }),
}));
vi.mock('@/login/hooks/useOnboardingComplete', () => ({
  useOnboardingComplete: () => ({ onboardingComplete: false, isLoading: false }),
}));

function renderAt(element: React.ReactElement) {
  return render(<MemoryRouter initialEntries={['/boards']}>{element}</MemoryRouter>);
}

describe('로딩 중 라우트 가드', () => {
  beforeEach(() => {
    authMock.value = { authState: { status: 'checking' }, currentUser: null, loading: true };
  });

  it('PrivateRoutes는 인증 확인 중이면 빈 화면 대신 로딩 셸을 그린다', () => {
    renderAt(<PrivateRoutes />);

    expect(screen.getByRole('status', { name: '불러오는 중' })).toBeInTheDocument();
  });

  it('RootRedirect는 판정 쿼리가 끝나기 전에 로딩 셸을 그린다', () => {
    renderAt(<RootRedirect />);

    expect(screen.getByRole('status', { name: '불러오는 중' })).toBeInTheDocument();
  });

  it('PrivateRoutes는 로그아웃 상태면 로딩 셸 없이 로그인 화면으로 보낸다', () => {
    authMock.value = { authState: { status: 'signedOut' }, currentUser: null, loading: false };

    render(
      <MemoryRouter initialEntries={['/boards']}>
        <Routes>
          <Route element={<PrivateRoutes />}>
            <Route path="/boards" element={<div>보드</div>} />
          </Route>
          <Route path="/login" element={<div>로그인 화면</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('로그인 화면')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: '불러오는 중' })).not.toBeInTheDocument();
  });
});
