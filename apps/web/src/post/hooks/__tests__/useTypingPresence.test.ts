// @vitest-environment jsdom
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { fakeClock } from '@/test/doubles';
import { useTypingPresence } from '../useTypingPresence';

describe('useTypingPresence', () => {
  const clock = fakeClock({ now: '2026-01-01T00:00:00Z' });

  it('stays typing through continuous pings shorter than idleDelay', () => {
    const { result } = renderHook(() => useTypingPresence({ idleDelay: 2000 }));

    for (let i = 0; i < 30; i++) {
      act(() => {
        result.current.ping();
        clock.advance(100);
      });
    }

    expect(result.current.isTyping).toBe(true);
  });

  it('goes idle after idleDelay passes with no ping', () => {
    const { result } = renderHook(() => useTypingPresence({ idleDelay: 2000 }));

    act(() => {
      result.current.ping();
    });
    expect(result.current.isTyping).toBe(true);

    act(() => {
      clock.advance(2000);
    });
    expect(result.current.isTyping).toBe(false);
  });

  it('resets the idle countdown on each ping', () => {
    const { result } = renderHook(() => useTypingPresence({ idleDelay: 2000 }));

    act(() => {
      result.current.ping();
    });
    act(() => {
      clock.advance(1500);
    });
    expect(result.current.isTyping).toBe(true);

    act(() => {
      result.current.ping();
    });
    act(() => {
      clock.advance(1500);
    });
    expect(result.current.isTyping).toBe(true);

    act(() => {
      clock.advance(500);
    });
    expect(result.current.isTyping).toBe(false);
  });

  it('clears the pending timeout on unmount', () => {
    const { result, unmount } = renderHook(() =>
      useTypingPresence({ idleDelay: 2000 }),
    );

    act(() => {
      result.current.ping();
    });

    unmount();

    expect(() => {
      clock.advance(5000);
    }).not.toThrow();
  });
});
