// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { fakeImageLoader } from '@/test/doubles';
import {
  computeScaledDimensions,
  needsReencoding,
  processImageForUpload,
} from './ImageUtils';

const FIVE_MB = 5 * 1024 * 1024;
const MAX_DIM = 1200;

function createFile(name: string, size: number, type: string): File {
  const buffer = new ArrayBuffer(size);
  return new File([buffer], name, { type });
}

describe('processImageForUpload', () => {
  describe('이미지가 기본 크기로 불러와질 때', () => {
    fakeImageLoader({ width: 100, height: 100 });

    it('emits only the resizing stage', async () => {
      const jpegFile = createFile('photo.jpg', 1024, 'image/jpeg');

      const stages: string[] = [];
      await processImageForUpload(jpegFile, {
        onStage: (stage) => stages.push(stage),
      });

      expect(stages).toEqual(['resizing']);
    });
  });

  describe('이미지가 최대 크기 안으로 불러와질 때', () => {
    fakeImageLoader({ width: 800, height: 600 });

    it('returns didResize=false when image is within max dimension', async () => {
      const jpegFile = createFile('small.jpg', 1024, 'image/jpeg');

      const result = await processImageForUpload(jpegFile);

      expect(result.didResize).toBe(false);
      expect(result.resizeFailed).toBe(false);
      expect(result.file).toBe(jpegFile);
      expect(result.rawSize).toBe(1024);
    });
  });

  describe('파일을 읽지 못할 때', () => {
    fakeImageLoader({ width: 100, height: 100, fileReader: 'error' });

    it('reports onError with resize failure when canvas decoding throws', async () => {
      const jpegFile = createFile('photo.jpg', 1024, 'image/jpeg');

      const onError = vi.fn();
      const result = await processImageForUpload(jpegFile, { onError });

      expect(result.resizeFailed).toBe(true);
      expect(onError).toHaveBeenCalledWith('resize', expect.anything());
    });
  });
});

describe('needsReencoding', () => {
  it('returns false when dimensions and byte size are both within limits', () => {
    expect(needsReencoding(1024, { width: 800, height: 600 }, MAX_DIM, FIVE_MB)).toBe(false);
  });

  it('returns true when width exceeds the dimension cap', () => {
    expect(needsReencoding(1024, { width: MAX_DIM + 1, height: 600 }, MAX_DIM, FIVE_MB)).toBe(
      true,
    );
  });

  it('returns true when height exceeds the dimension cap', () => {
    expect(needsReencoding(1024, { width: 600, height: MAX_DIM + 1 }, MAX_DIM, FIVE_MB)).toBe(
      true,
    );
  });

  it('returns true when byte size exceeds the cap even if dimensions are small', () => {
    expect(needsReencoding(FIVE_MB + 1, { width: 800, height: 800 }, MAX_DIM, FIVE_MB)).toBe(
      true,
    );
  });

  it('returns false at the exact byte cap', () => {
    expect(needsReencoding(FIVE_MB, { width: 800, height: 800 }, MAX_DIM, FIVE_MB)).toBe(false);
  });

  it('returns false at the exact dimension cap', () => {
    expect(needsReencoding(1024, { width: MAX_DIM, height: MAX_DIM }, MAX_DIM, FIVE_MB)).toBe(
      false,
    );
  });
});

describe('computeScaledDimensions', () => {
  it('returns dimensions unchanged when both axes are within the cap', () => {
    expect(computeScaledDimensions({ width: 800, height: 600 }, MAX_DIM)).toEqual({
      width: 800,
      height: 600,
    });
  });

  it('scales a landscape image by width and preserves aspect ratio', () => {
    expect(computeScaledDimensions({ width: 2400, height: 1200 }, MAX_DIM)).toEqual({
      width: 1200,
      height: 600,
    });
  });

  it('scales a portrait image by height and preserves aspect ratio', () => {
    expect(computeScaledDimensions({ width: 1200, height: 2400 }, MAX_DIM)).toEqual({
      width: 600,
      height: 1200,
    });
  });

  it('scales a square image by either axis to the cap', () => {
    expect(computeScaledDimensions({ width: 2000, height: 2000 }, MAX_DIM)).toEqual({
      width: 1200,
      height: 1200,
    });
  });

  it('rounds the dependent axis to the nearest integer', () => {
    // 1000 / 1500 * 1200 = 800
    expect(computeScaledDimensions({ width: 1500, height: 1000 }, MAX_DIM)).toEqual({
      width: 1200,
      height: 800,
    });
    // odd ratio: 1999 / 3000 * 1200 = 799.6 → rounds to 800
    expect(computeScaledDimensions({ width: 3000, height: 1999 }, MAX_DIM)).toEqual({
      width: 1200,
      height: 800,
    });
  });

  it('does not upscale when both axes are smaller than the cap', () => {
    expect(computeScaledDimensions({ width: 100, height: 50 }, MAX_DIM)).toEqual({
      width: 100,
      height: 50,
    });
  });
});
