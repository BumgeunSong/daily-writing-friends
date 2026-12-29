// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { useCallback, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fakeIntersectionObserver } from '@/test/doubles';
import { useInfiniteScroll } from '../useInfiniteScroll';

interface HarnessProps {
  hasNextPage: boolean | undefined;
  isFetchingNextPage?: boolean;
  target?: 'first' | 'second' | 'none';
}

function Harness({ hasNextPage, isFetchingNextPage = false, target = 'first' }: HarnessProps) {
  const [fetchCount, setFetchCount] = useState(0);
  const fetchNextPage = useCallback(async () => setFetchCount((count) => count + 1), []);
  const { observerRef, isInView, isLoading } = useInfiniteScroll({
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  });
  return (
    <>
      {target === 'first' && <div ref={observerRef} role="region" aria-label="첫 감시 대상" />}
      {target === 'second' && <div ref={observerRef} role="region" aria-label="둘째 감시 대상" />}
      <output>{`inView:${isInView} loading:${isLoading} fetched:${fetchCount}`}</output>
    </>
  );
}

describe('useInfiniteScroll', () => {
  const observer = fakeIntersectionObserver();

  describe('관찰 대상', () => {
    it('ref를 단 요소가 화면에 들어오면 inView가 된다', () => {
      render(<Harness hasNextPage={false} />);

      act(() => observer.enter(screen.getByRole('region', { name: '첫 감시 대상' })));

      expect(screen.getByRole('status')).toHaveTextContent('inView:true');
    });

    it('요소가 화면에서 나가면 inView가 풀린다', () => {
      render(<Harness hasNextPage={false} />);
      act(() => observer.enter(screen.getByRole('region', { name: '첫 감시 대상' })));

      act(() => observer.leave(screen.getByRole('region', { name: '첫 감시 대상' })));

      expect(screen.getByRole('status')).toHaveTextContent('inView:false');
    });

    it('ref가 다른 요소로 바뀌면 이전 요소는 더 관찰하지 않는다', () => {
      const { rerender } = render(<Harness hasNextPage target="first" />);
      const first = screen.getByRole('region', { name: '첫 감시 대상' });

      rerender(<Harness hasNextPage target="second" />);

      expect(() => observer.enter(first)).toThrow('관찰하지 않는 대상');
      act(() => observer.enter(screen.getByRole('region', { name: '둘째 감시 대상' })));
      expect(screen.getByRole('status')).toHaveTextContent('inView:true');
    });

    it('ref가 null이 되면 이전 요소를 더 관찰하지 않는다', () => {
      const { rerender } = render(<Harness hasNextPage target="first" />);
      const first = screen.getByRole('region', { name: '첫 감시 대상' });

      rerender(<Harness hasNextPage target="none" />);

      expect(() => observer.enter(first)).toThrow('관찰하지 않는 대상');
    });

    it('언마운트하면 요소를 더 관찰하지 않는다', () => {
      const { unmount } = render(<Harness hasNextPage />);
      const first = screen.getByRole('region', { name: '첫 감시 대상' });

      unmount();

      expect(() => observer.enter(first)).toThrow('관찰하지 않는 대상');
    });
  });

  describe('요소가 화면에 들어올 때', () => {
    it('다음 페이지가 있고 불러오는 중이 아니면 다음 페이지를 불러온다', () => {
      render(<Harness hasNextPage />);

      act(() => observer.enter(screen.getByRole('region', { name: '첫 감시 대상' })));

      expect(screen.getByRole('status')).toHaveTextContent('fetched:1');
    });

    it.each([
      ['다음 페이지가 없으면', { hasNextPage: false }],
      ['다음 페이지 여부를 모르면', { hasNextPage: undefined }],
      ['이미 불러오는 중이면', { hasNextPage: true, isFetchingNextPage: true }],
    ])('%s 불러오지 않는다', (_name, props) => {
      render(<Harness {...props} />);

      act(() => observer.enter(screen.getByRole('region', { name: '첫 감시 대상' })));

      expect(screen.getByRole('status')).toHaveTextContent('inView:true');
      expect(screen.getByRole('status')).toHaveTextContent('fetched:0');
    });

    it('요소가 화면 밖이면 불러오지 않는다', () => {
      render(<Harness hasNextPage />);

      act(() => observer.leave(screen.getByRole('region', { name: '첫 감시 대상' })));

      expect(screen.getByRole('status')).toHaveTextContent('fetched:0');
    });
  });

  describe('반환값', () => {
    it('처음에는 inView가 아니다', () => {
      render(<Harness hasNextPage />);

      expect(screen.getByRole('status')).toHaveTextContent('inView:false');
    });

    it('isLoading은 isFetchingNextPage를 따른다', () => {
      const { rerender } = render(<Harness hasNextPage isFetchingNextPage={false} />);
      expect(screen.getByRole('status')).toHaveTextContent('loading:false');

      rerender(<Harness hasNextPage isFetchingNextPage />);

      expect(screen.getByRole('status')).toHaveTextContent('loading:true');
    });
  });
});
