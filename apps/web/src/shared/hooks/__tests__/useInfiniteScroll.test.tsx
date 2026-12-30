// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { useCallback, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fakeIntersectionObserver } from '@/test/doubles';
import { useInfiniteScroll } from '../useInfiniteScroll';

interface HarnessProps {
  hasNextPage: boolean;
  isFetchingNextPage?: boolean;
}

function Harness({ hasNextPage, isFetchingNextPage = false }: HarnessProps) {
  const [fetchCount, setFetchCount] = useState(0);
  const fetchNextPage = useCallback(async () => setFetchCount((count) => count + 1), []);
  const { observerRef } = useInfiniteScroll({ hasNextPage, fetchNextPage, isFetchingNextPage });
  return (
    <>
      <div ref={observerRef} role="region" aria-label="목록 끝" />
      <output>{`fetched:${fetchCount}`}</output>
    </>
  );
}

describe('useInfiniteScroll', () => {
  const observer = fakeIntersectionObserver();
  const target = () => screen.getByRole('region', { name: '목록 끝' });

  it('목록 끝이 보이면 다음 페이지를 가져온다', () => {
    render(<Harness hasNextPage />);

    act(() => observer.enter(target()));

    expect(screen.getByRole('status')).toHaveTextContent('fetched:1');
  });

  it('다음 페이지가 없으면 가져오지 않는다', () => {
    render(<Harness hasNextPage={false} />);

    act(() => observer.enter(target()));

    expect(screen.getByRole('status')).toHaveTextContent('fetched:0');
  });

  it('이미 가져오는 중이면 가져오지 않는다', () => {
    render(<Harness hasNextPage isFetchingNextPage />);

    act(() => observer.enter(target()));

    expect(screen.getByRole('status')).toHaveTextContent('fetched:0');
  });

  it('다 가져온 뒤 목록 끝이 다시 보여도 가져오지 않는다', () => {
    const { rerender } = render(<Harness hasNextPage />);
    act(() => observer.enter(target()));
    rerender(<Harness hasNextPage={false} />);

    act(() => observer.leave(target()));
    act(() => observer.enter(target()));

    expect(screen.getByRole('status')).toHaveTextContent('fetched:1');
  });

  it('언마운트하면 목록 끝을 더 관찰하지 않는다', () => {
    const { unmount } = render(<Harness hasNextPage />);
    const end = target();

    unmount();

    expect(() => observer.enter(end)).toThrow('관찰하지 않는 대상');
  });
});
