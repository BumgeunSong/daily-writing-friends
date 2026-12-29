import { render } from '@testing-library/react';
import { inRouterStub } from '@/test/utils/routerStub';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeClock } from '@/test/doubles';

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
  let scrollIntoView: ReturnType<typeof vi.fn>;

  const clock = fakeClock({ now: '2026-01-01T00:00:00Z' });

  beforeEach(() => {
    scrollIntoView = vi.fn();
    // jsdom does not implement scrollIntoView; install a stub to observe calls.
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  it('scrolls the ?commentId target into view once it has rendered', () => {
    renderAt('/board/b/post/p?commentId=c-1');

    clock.advance(50);

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
  });

  it('does nothing when the URL has no deep-link target', () => {
    renderAt('/board/b/post/p');

    clock.advance(50);

    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('does not scroll when the target element is absent (degrades to top)', () => {
    renderAt('/board/b/post/p?replyId=missing');

    clock.advance(200);

    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
