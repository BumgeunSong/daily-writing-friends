import { describe, it, expect } from 'vitest';

import { diagnoseImageDecode } from './imageDecodeDiagnostics';

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));
const uint16 = (value: number) => [value >> 8, value & 0xff];

const segment = (marker: number, payload: number[]) => [
  0xff,
  marker,
  ...uint16(payload.length + 2),
  ...payload,
];
const frameHeader = (marker: number, width: number, height: number, componentCount: number) =>
  segment(marker, [8, ...uint16(height), ...uint16(width), componentCount, 0, 0, 0]);
const exifWithOrientation = (orientation: number) =>
  segment(0xe1, [
    ...ascii('Exif'), 0, 0,
    ...ascii('MM'), 0, 42, 0, 0, 0, 8,
    ...uint16(1),
    ...uint16(0x0112), ...uint16(3), 0, 0, 0, 1, ...uint16(orientation), 0, 0,
  ]);
const iccProfile = () => segment(0xe2, [...ascii('ICC_PROFILE'), 0, 1, 1, 0]);
const jpeg = (...segments: number[][]) => [0xff, 0xd8, ...segments.flat(), 0xff, 0xda];

const END_OF_JPEG = [0xff, 0xd9];
const bytesOf = (values: number[], tail: number[] = END_OF_JPEG) => ({
  head: new Uint8Array(values),
  tail: new Uint8Array(tail),
});
const declaredJpeg = { type: 'image/jpeg', name: 'IMG_0001.JPG', size: 286_000 };

describe('diagnoseImageDecode', () => {
  describe('when a JPEG has a baseline frame header', () => {
    it('reports format, dimensions, and non-progressive RGB', () => {
      const result = diagnoseImageDecode(bytesOf(jpeg(frameHeader(0xc0, 4000, 3000, 3))), declaredJpeg);
      expect(result).toEqual({
        detectedFormat: 'jpeg',
        declaredType: 'image/jpeg',
        extension: 'jpg',
        isDeclaredTypeMismatch: false,
        fileSize: 286_000,
        width: 4000,
        height: 3000,
        isProgressive: false,
        componentCount: 3,
        hasJpegEndMarker: true,
      });
    });
  });

  describe('when a JPEG is progressive with 4 components (CMYK)', () => {
    it('flags progressive and component count 4', () => {
      const result = diagnoseImageDecode(bytesOf(jpeg(frameHeader(0xc2, 10, 20, 4))), declaredJpeg);
      expect(result).toMatchObject({ isProgressive: true, componentCount: 4 });
    });
  });

  describe('when a JPEG carries an ICC profile and EXIF orientation', () => {
    it('reports both', () => {
      const result = diagnoseImageDecode(
        bytesOf(jpeg(exifWithOrientation(6), iccProfile(), frameHeader(0xc0, 10, 20, 3))),
        declaredJpeg,
      );
      expect(result).toMatchObject({ hasIccProfile: true, exifOrientation: 6, width: 10, height: 20 });
    });
  });

  describe('when a JPEG lacks the end marker (truncated upload)', () => {
    it('reports hasJpegEndMarker false', () => {
      const result = diagnoseImageDecode(
        bytesOf(jpeg(frameHeader(0xc0, 10, 20, 3)), [0x12, 0x34]),
        declaredJpeg,
      );
      expect(result.hasJpegEndMarker).toBe(false);
    });
  });

  describe('when a JPEG has no frame header', () => {
    it('reports the format without dimensions', () => {
      const result = diagnoseImageDecode(bytesOf(jpeg()), declaredJpeg);
      expect(result.detectedFormat).toBe('jpeg');
      expect(result.width).toBeUndefined();
    });
  });

  describe('when the bytes are HEIC but declared as JPEG', () => {
    it('detects heic and flags the mismatch', () => {
      const heic = [0, 0, 0, 24, ...ascii('ftypheic'), 0, 0, 0, 0];
      const result = diagnoseImageDecode(bytesOf(heic), declaredJpeg);
      expect(result).toMatchObject({ detectedFormat: 'heic', isDeclaredTypeMismatch: true });
    });
  });

  describe('when the bytes are AVIF', () => {
    it('detects avif', () => {
      const avif = [0, 0, 0, 24, ...ascii('ftypavif'), 0, 0, 0, 0];
      expect(diagnoseImageDecode(bytesOf(avif), declaredJpeg).detectedFormat).toBe('avif');
    });
  });

  describe('when the bytes are PNG, WebP, GIF', () => {
    it.each([
      ['png', [0x89, ...ascii('PNG'), 0x0d, 0x0a, 0x1a, 0x0a]],
      ['webp', [...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP')]],
      ['gif', ascii('GIF89a')],
    ])('detects %s', (format, values) => {
      const declared = { type: `image/${format}`, name: `a.${format}`, size: 1 };
      const result = diagnoseImageDecode(bytesOf(values), declared);
      expect(result).toMatchObject({ detectedFormat: format, isDeclaredTypeMismatch: false });
    });
  });

  describe('when the bytes are unrecognised', () => {
    it('reports unknown and a mismatch, without JPEG-only fields', () => {
      const result = diagnoseImageDecode(bytesOf(ascii('<html>')), declaredJpeg);
      expect(result).toMatchObject({ detectedFormat: 'unknown', isDeclaredTypeMismatch: true });
      expect(result).not.toHaveProperty('hasJpegEndMarker');
    });
  });

  describe('when the bytes are empty', () => {
    it('reports unknown instead of throwing', () => {
      const result = diagnoseImageDecode({ head: new Uint8Array(), tail: new Uint8Array() }, declaredJpeg);
      expect(result.detectedFormat).toBe('unknown');
    });
  });

  describe('when the file name has an odd extension', () => {
    it.each([
      ['photo', ''],
      ['photo.', ''],
      ['photo.한글', ''],
      ['photo.verylongext', ''],
      ['photo.JPEG', 'jpeg'],
    ])('reduces %s to %j without leaking the name', (name, expected) => {
      const result = diagnoseImageDecode(bytesOf([]), { ...declaredJpeg, name });
      expect(result.extension).toBe(expected);
      expect(JSON.stringify(result)).not.toContain('photo');
    });
  });
});
