import { vi } from 'vitest';
import { defineFake } from './defineFake';

export interface ImageLoaderScenario {
  readonly width: number;
  readonly height: number;
  /** FileReader가 파일을 읽는 결과. 기본은 성공이다. */
  readonly fileReader?: 'ok' | 'error';
}

/**
 * createImageBitmap이 없는 브라우저에서 이미지를 불러오는 경로(Image, FileReader, requestAnimationFrame)를 대신한다.
 * 불러온 이미지는 선언한 크기를 갖는다.
 */
export function fakeImageLoader({ width, height, fileReader = 'ok' }: ImageLoaderScenario): void {
  defineFake<void>({
    install: () => {
      class FakeImage {
        width = width;
        height = height;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_: string) {
          setTimeout(() => this.onload?.(), 0);
        }
      }
      class FakeFileReader {
        result = 'data:image/jpeg;base64,test';
        onload: (() => void) | null = null;
        onerror: ((event: unknown) => void) | null = null;
        readAsDataURL(): void {
          setTimeout(() => {
            if (fileReader === 'error') this.onerror?.(new Error('file read failed'));
            else this.onload?.();
          }, 0);
        }
      }
      vi.stubGlobal('createImageBitmap', undefined);
      vi.stubGlobal('Image', FakeImage);
      vi.stubGlobal('FileReader', FakeFileReader);
      vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
        callback();
        return 0;
      });
    },
    teardown: () => vi.unstubAllGlobals(),
  });
}
