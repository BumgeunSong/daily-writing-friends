import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeWindowScroll } from '@/test/doubles';
import { useRouteScrollRestoration } from './useRouteScrollRestoration';

const useNavigationTypeMock = vi.fn<() => 'POP' | 'PUSH' | 'REPLACE'>();

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return {
    ...actual,
    useNavigationType: () => useNavigationTypeMock(),
  };
});

describe('useRouteScrollRestoration', () => {
  const scroll = fakeWindowScroll();

  beforeEach(() => {
    window.sessionStorage.clear();
    useNavigationTypeMock.mockReset();
  });

  it('POP으로 돌아오면 저장된 스크롤을 복원한다', () => {
    useNavigationTypeMock.mockReturnValue('POP');
    window.sessionStorage.setItem('route-scroll:board-29', '240');
    renderHook(() => useRouteScrollRestoration('board-29'));

    expect(scroll.requested()).toEqual({ top: 240, behavior: 'instant' });
  });

  it('PUSH 진입은 기본으로 복원하지 않는다', () => {
    useNavigationTypeMock.mockReturnValue('PUSH');
    window.sessionStorage.setItem('route-scroll:board-29', '240');
    renderHook(() => useRouteScrollRestoration('board-29'));

    expect(scroll.requested()).toBeUndefined();
  });

  it('restoreOnMount가 true면 PUSH 진입에서도 복원한다', () => {
    useNavigationTypeMock.mockReturnValue('PUSH');
    window.sessionStorage.setItem('route-scroll:board-29', '240');
    renderHook(() => useRouteScrollRestoration('board-29', { restoreOnMount: true }));

    expect(scroll.requested()).toEqual({ top: 240, behavior: 'instant' });
  });
});
