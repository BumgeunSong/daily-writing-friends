// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { WritingStatus } from '@/stats/model/WritingStatus';
import { fakeClock } from '@/test/doubles';
import { useCountupTimer } from '../useCountupTimer';

function Timer({
  targetTime,
  status,
  reached,
}: {
  targetTime: number;
  status: WritingStatus;
  reached: boolean;
}) {
  const [reachNotices, setReachNotices] = useState(0);
  const { elapsedTime } = useCountupTimer({
    targetTime,
    status,
    onReach: () => setReachNotices((count) => count + 1),
    reached,
  });
  return (
    <>
      <p>경과 {elapsedTime}초</p>
      <p>목표 도달 알림 {reachNotices}번</p>
    </>
  );
}

describe('useCountupTimer', () => {
  const clock = fakeClock({ now: '2026-01-01T00:00:00Z' });

  function advance(ms: number) {
    act(() => clock.advance(ms));
  }

  it('글을 쓰는 동안 경과 시간이 늘어난다', () => {
    render(<Timer targetTime={300} status={WritingStatus.Writing} reached={false} />);
    expect(screen.getByText('경과 0초')).toBeInTheDocument();

    advance(3000);
    expect(screen.getByText('경과 3초')).toBeInTheDocument();
  });

  it('일시정지하면 경과 시간이 멈춘다', () => {
    const { rerender } = render(
      <Timer targetTime={300} status={WritingStatus.Writing} reached={false} />,
    );

    advance(3000);
    expect(screen.getByText('경과 3초')).toBeInTheDocument();

    rerender(<Timer targetTime={300} status={WritingStatus.Paused} reached={false} />);

    advance(5000);
    expect(screen.getByText('경과 3초')).toBeInTheDocument();
  });

  it('목표 시간에 닿으면 도달을 알린다', () => {
    render(<Timer targetTime={3} status={WritingStatus.Writing} reached={false} />);

    advance(2000);
    expect(screen.getByText('목표 도달 알림 0번')).toBeInTheDocument();

    advance(1000);
    expect(screen.getByText('목표 도달 알림 1번')).toBeInTheDocument();
  });

  it('이미 도달한 뒤에는 다시 알리지 않는다', () => {
    const { rerender } = render(
      <Timer targetTime={3} status={WritingStatus.Writing} reached={false} />,
    );

    advance(3000);
    expect(screen.getByText('목표 도달 알림 1번')).toBeInTheDocument();

    rerender(<Timer targetTime={3} status={WritingStatus.Writing} reached />);

    advance(3000);
    expect(screen.getByText('목표 도달 알림 1번')).toBeInTheDocument();
  });
});
