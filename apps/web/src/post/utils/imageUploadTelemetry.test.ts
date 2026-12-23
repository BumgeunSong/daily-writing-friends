import * as Sentry from '@sentry/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { captureProcessingFailure } from './imageUploadTelemetry';

vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));

const decodeError = Object.assign(new Error('The source image could not be decoded.'), {
  name: 'InvalidStateError',
});

const heicBytes = [0, 0, 0, 24, ...[...'ftypheic'].map((char) => char.charCodeAt(0))];

// jsdom's Blob has no arrayBuffer(), so slice() is stubbed to hand back the bytes.
const fileWithBytes = (bytes: number[], { name, type }: { name: string; type: string }) => {
  const file = new File([new Uint8Array(bytes)], name, { type });
  const sliceOf = (start: number) => ({
    arrayBuffer: async () => new Uint8Array(bytes).slice(start).buffer,
  });
  return Object.assign(file, { slice: sliceOf });
};

describe('captureProcessingFailure', () => {
  beforeEach(() => vi.mocked(Sentry.captureException).mockClear());

  describe('when the failing file is provided', () => {
    it('attaches structural diagnostics and the original decode error', async () => {
      const file = fileWithBytes(heicBytes, { name: 'IMG.jpg', type: 'image/jpeg' });

      await captureProcessingFailure('resize', decodeError, file);

      expect(Sentry.captureException).toHaveBeenCalledWith(decodeError, {
        tags: { feature: 'image_upload', operation: 'resize' },
        extra: expect.objectContaining({
          detectedFormat: 'heic',
          isDeclaredTypeMismatch: true,
          extension: 'jpg',
          decodeErrorName: 'InvalidStateError',
          decodeErrorMessage: 'The source image could not be decoded.',
        }),
      });
    });
  });

  describe('when reading the file bytes fails', () => {
    it('still reports the error, flagged as diagnosticsUnavailable, without throwing', async () => {
      const file = Object.assign(new File(['x'], 'IMG.jpg', { type: 'image/jpeg' }), {
        slice: () => ({ arrayBuffer: () => Promise.reject(new Error('read failed')) }),
      });

      await expect(captureProcessingFailure('resize', decodeError, file)).resolves.toBeUndefined();

      expect(Sentry.captureException).toHaveBeenCalledWith(decodeError, {
        tags: { feature: 'image_upload', operation: 'resize' },
        extra: {
          diagnosticsUnavailable: true,
          decodeErrorName: 'InvalidStateError',
          decodeErrorMessage: 'The source image could not be decoded.',
          decodeMethod: expect.any(String),
        },
      });
    });
  });

  describe('when no file is provided', () => {
    it('reports with tags only, as before', async () => {
      await captureProcessingFailure('resize', decodeError);

      expect(Sentry.captureException).toHaveBeenCalledWith(decodeError, {
        tags: { feature: 'image_upload', operation: 'resize' },
      });
    });
  });
});
