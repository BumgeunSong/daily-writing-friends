import { render, screen } from '@testing-library/react';
import { inRouterStub } from '@/test/utils/routerStub';
import { describe, expect, it } from 'vitest';

import { fakeClock, fakeScrollIntoView } from '@/test/doubles';

import { useScrollToDeepLinkTarget } from './useScrollToDeepLinkTarget';

function Host() {
  useScrollToDeepLinkTarget();
  return <div id="comment-c-1">target comment</div>;
}

function renderAt(url: string) {
  return render(
    inRouterStub(
      <Host />,
      { initialEntries: [url] },
    ),
  );
}

describe('useScrollToDeepLinkTarget', () => {
  const clock = fakeClock({ now: '2026-01-01T00:00:00Z' });
  const scroll = fakeScrollIntoView();

  it('scrolls the ?commentId target into view once it has rendered', () => {
    renderAt('/board/b/post/p?commentId=c-1');

    clock.advance(50);

    expect(scroll.requested()?.target).toBe(screen.getByText('target comment'));
    expect(scroll.requested()?.options).toEqual({ behavior: 'smooth', block: 'center' });
  });

  it('does nothing when the URL has no deep-link target', () => {
    renderAt('/board/b/post/p');

    clock.advance(50);

    expect(scroll.requested()).toBeUndefined();
  });

  it('does not scroll when the target element is absent (degrades to top)', () => {
    renderAt('/board/b/post/p?replyId=missing');

    clock.advance(200);

    expect(scroll.requested()).toBeUndefined();
  });
});
