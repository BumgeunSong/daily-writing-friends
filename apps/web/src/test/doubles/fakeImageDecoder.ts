import { vi } from 'vitest';
import { defineFake } from './defineFake';

const noop = (): void => undefined;

/** createImageBitmap이 돌려줄 이미지 크기를 정한다. */
export function fakeImageDecoder(size: { readonly width: number; readonly height: number }): void {
  defineFake<void>({
    install: () => {
      vi.stubGlobal('createImageBitmap', () => Promise.resolve({ ...size, close: noop }));
    },
    teardown: () => vi.unstubAllGlobals(),
  });
}
