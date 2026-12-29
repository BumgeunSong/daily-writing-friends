// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { fakeClock } from '@/test/doubles';
import { useState } from 'react';
import { useInterval } from '../useInterval';

function Ticker({ onTick, delay }: { onTick: () => void; delay: number | null }) {
  useInterval(onTick, delay);
  return null;
}

function Counter({
  delay,
  step = 1,
  tickerMounted = true,
}: {
  delay: number | null;
  step?: number;
  tickerMounted?: boolean;
}) {
  const [total, setTotal] = useState(0);
  return (
    <>
      <p>합계 {total}</p>
      {tickerMounted && <Ticker onTick={() => setTotal((current) => current + step)} delay={delay} />}
    </>
  );
}

describe('useInterval', () => {
  const clock = fakeClock({ now: '2026-01-01T00:00:00Z' });

  function advance(ms: number) {
    act(() => clock.advance(ms));
  }

  it('지정한 간격마다 한 번씩 실행한다', () => {
    render(<Counter delay={1000} />);
    expect(screen.getByText('합계 0')).toBeInTheDocument();

    advance(1000);
    expect(screen.getByText('합계 1')).toBeInTheDocument();

    advance(1000);
    expect(screen.getByText('합계 2')).toBeInTheDocument();
  });

  it('간격이 null이면 실행하지 않는다', () => {
    render(<Counter delay={null} />);

    advance(5000);
    expect(screen.getByText('합계 0')).toBeInTheDocument();
  });

  it('사라진 뒤에는 실행하지 않는다', () => {
    const { rerender } = render(<Counter delay={1000} />);

    advance(1000);
    expect(screen.getByText('합계 1')).toBeInTheDocument();

    rerender(<Counter delay={1000} tickerMounted={false} />);

    advance(5000);
    expect(screen.getByText('합계 1')).toBeInTheDocument();
  });

  it('실행할 내용이 바뀌어도 간격은 처음부터 다시 세지 않고 새 내용으로 실행한다', () => {
    const { rerender } = render(<Counter delay={1000} step={1} />);

    advance(500);
    rerender(<Counter delay={1000} step={10} />);
    advance(500);

    expect(screen.getByText('합계 10')).toBeInTheDocument();
  });

  it('간격이 바뀌면 새 간격으로 다시 시작한다', () => {
    const { rerender } = render(<Counter delay={1000} />);

    advance(1000);
    expect(screen.getByText('합계 1')).toBeInTheDocument();

    rerender(<Counter delay={null} />);
    advance(5000);
    expect(screen.getByText('합계 1')).toBeInTheDocument();

    rerender(<Counter delay={500} />);
    advance(500);
    expect(screen.getByText('합계 2')).toBeInTheDocument();
  });
});
