import * as Sentry from '@sentry/react';
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { toast } from 'sonner';

import {
  commentImageReducer,
  buildCommentImagePath,
  validateCommentImage,
  type CommentImageState,
} from '@/comment/utils/commentImage';
import { getCurrentUserId, removeImage, uploadImage } from '@/shared/external/imageStorage';

const BUCKET = 'comment-images';

const discardUploadedFile = (path: string) => {
  removeImage(BUCKET, path).catch((error) => {
    // A leftover file is harmless; surface it for monitoring only.
    Sentry.captureException(error, { tags: { feature: 'comment_image', operation: 'discard' } });
  });
};

/**
 * Owns one pending comment/reply image: validate, upload right away, and keep
 * the bucket free of files that never get posted (remove, replace, close).
 * `consume` hands the uploaded path over to a posted comment and clears the slot
 * without deleting it.
 */
export function useCommentImageAttachment() {
  const [image, dispatch] = useReducer(commentImageReducer, { status: 'none' } as CommentImageState);
  const imageRef = useRef(image);
  imageRef.current = image;
  // Bumped on every select/remove so a late upload result can tell it was superseded.
  const attemptRef = useRef(0);

  const releasePreview = (state: CommentImageState) => {
    if (state.status !== 'none') URL.revokeObjectURL(state.previewUrl);
  };

  const clear = useCallback((deleteFile: boolean) => {
    attemptRef.current += 1;
    const current = imageRef.current;
    if (current.status === 'none') return;
    releasePreview(current);
    if (deleteFile && current.status === 'uploaded') discardUploadedFile(current.path);
    dispatch({ type: 'remove' });
  }, []);

  const select = useCallback(
    async (file: File) => {
      const validation = validateCommentImage(file);
      if (!validation.valid) {
        toast.error(validation.message, { position: 'bottom-center' });
        return;
      }

      clear(true);
      const attempt = attemptRef.current;
      dispatch({ type: 'select', previewUrl: URL.createObjectURL(file) });

      let path: string | null = null;
      try {
        const uid = await getCurrentUserId();
        path = buildCommentImagePath(uid, file, new Date(), crypto.randomUUID());
        await uploadImage({ bucket: BUCKET, path, file, contentType: file.type });
      } catch (error) {
        Sentry.captureException(error, {
          tags: { feature: 'comment_image', operation: 'upload' },
          extra: { fileSize: file.size, fileType: file.type },
        });
        if (attempt === attemptRef.current) dispatch({ type: 'failed' });
        return;
      }

      if (attempt !== attemptRef.current) {
        discardUploadedFile(path);
        return;
      }
      dispatch({ type: 'uploaded', path });
    },
    [clear],
  );

  const remove = useCallback(() => clear(true), [clear]);
  const consume = useCallback(() => clear(false), [clear]);

  useEffect(
    () => () => {
      const current = imageRef.current;
      releasePreview(current);
      if (current.status === 'uploaded') discardUploadedFile(current.path);
    },
    [],
  );

  return { image, select, remove, consume };
}
