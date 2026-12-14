import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchCohortPostDates = vi.hoisted(() => vi.fn());

vi.mock('@/stats/external/stats.api', () => ({ fetchCohortPostDates }));
vi.mock('@/shared/hooks/useRemoteConfig', () => ({
  useRemoteConfig: () => ({ value: 'board-1' }),
}));

import { useCohortPostCount } from './useCohortPostCount';

const range = { firstDay: new Date('2026-12-06T15:00:00Z'), lastDay: new Date('2026-12-31T14:59:59Z') };

function setup(userId: string | undefined = 'u1') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useCohortPostCount(userId), { wrapper });
}

describe('useCohortPostCount', () => {
  beforeEach(() => {
    fetchCohortPostDates.mockReset();
  });

  it('조회 중에는 loading이다', () => {
    fetchCohortPostDates.mockReturnValue(new Promise(() => {}));
    expect(setup().result.current).toEqual({ status: 'loading' });
  });

  it('기수 기간이 없으면 none이다', async () => {
    fetchCohortPostDates.mockResolvedValue(null);
    const { result } = setup();
    await waitFor(() => expect(result.current).toEqual({ status: 'none' }));
  });

  it('조회가 실패하면 error다', async () => {
    fetchCohortPostDates.mockRejectedValue(new Error('down'));
    const { result } = setup();
    await waitFor(() => expect(result.current).toEqual({ status: 'error' }));
  });

  it('글이 없으면 ready 0개다', async () => {
    fetchCohortPostDates.mockResolvedValue({ range, createdAts: [] });
    const { result } = setup();
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', count: 0 }));
  });

  it('하루 3개는 2개로 센다', async () => {
    const d = (h: string) => new Date(`2026-12-10T${h}:00:00Z`);
    fetchCohortPostDates.mockResolvedValue({ range, createdAts: [d('01'), d('02'), d('03')] });
    const { result } = setup();
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', count: 2 }));
  });
});
