import * as Sentry from '@sentry/react';
import {
  diagnoseImageDecode,
  HEAD_BYTES_TO_INSPECT,
  TAIL_BYTES_TO_INSPECT,
  type ImageDecodeDiagnostics,
} from '@/post/utils/imageDecodeDiagnostics';
import type { ProcessingFailure } from '@/post/utils/ImageUtils';

const MAX_DECODE_ERROR_MESSAGE_LENGTH = 200;

const describeDecodeError = (error: unknown) => {
  if (!(error instanceof Error)) return { decodeErrorName: typeof error };
  return {
    decodeErrorName: error.name,
    decodeErrorMessage: error.message.slice(0, MAX_DECODE_ERROR_MESSAGE_LENGTH),
  };
};

const readImageBytes = async (file: File) => ({
  head: new Uint8Array(await file.slice(0, HEAD_BYTES_TO_INSPECT).arrayBuffer()),
  tail: new Uint8Array(await file.slice(-TAIL_BYTES_TO_INSPECT).arrayBuffer()),
});

const collectDiagnostics = async (file: File): Promise<ImageDecodeDiagnostics | undefined> => {
  try {
    return diagnoseImageDecode(await readImageBytes(file), file);
  } catch {
    return undefined;
  }
};

const captureProcessingFailure = async (
  failure: ProcessingFailure,
  error: unknown,
  file?: File,
): Promise<void> => {
  const diagnostics = file && (await collectDiagnostics(file));
  const extra = file && {
    ...(diagnostics ?? { diagnosticsUnavailable: true }),
    ...describeDecodeError(error),
    decodeMethod: typeof createImageBitmap === 'function' ? 'createImageBitmap' : 'imageElement',
  };
  Sentry.captureException(error, {
    tags: { feature: 'image_upload', operation: failure },
    ...(extra && { extra }),
  });
};

export { captureProcessingFailure };
