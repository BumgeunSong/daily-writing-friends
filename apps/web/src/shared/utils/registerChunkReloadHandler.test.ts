// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerChunkReloadHandler } from './registerChunkReloadHandler';

function failToLoadStaleChunk(): Event {
  const event = new Event('vite:preloadError', { cancelable: true });
  Object.assign(event, { payload: new Error('Failed to fetch dynamically imported module') });
  window.dispatchEvent(event);
  return event;
}

describe('registerChunkReloadHandler', () => {
  const reload = vi.fn();
  const originalLocation = window.location;

  beforeEach(() => {
    sessionStorage.clear();
    reload.mockClear();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, reload },
    });
    registerChunkReloadHandler();
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  });

  it('배포 직후 오래된 청크를 못 받으면 페이지를 한 번 새로고침한다', () => {
    const event = failToLoadStaleChunk();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('새로고침 직후에도 같은 실패가 반복되면 무한 새로고침 대신 오류를 그대로 둔다', () => {
    failToLoadStaleChunk();
    reload.mockClear();

    const event = failToLoadStaleChunk();

    expect(reload).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });
});
