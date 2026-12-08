export const COMMENT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const FORMATS = [
  { mime: 'image/jpeg', extension: 'jpg' },
  { mime: 'image/png', extension: 'png' },
  { mime: 'image/webp', extension: 'webp' },
  { mime: 'image/gif', extension: 'gif' },
] as const;

export const COMMENT_IMAGE_ACCEPT = FORMATS.map((f) => f.mime).join(',');

const BYTES_PER_MB = 1024 * 1024;

export const formatFileSize = (bytes: number): string => `${(bytes / BYTES_PER_MB).toFixed(1)}MB`;

const describeFormat = (file: File): string => {
  const dot = file.name.lastIndexOf('.');
  if (dot !== -1 && dot < file.name.length - 1) return file.name.slice(dot + 1).toLowerCase();
  return file.type.split('/')[1] || '알 수 없는';
};

export type CommentImageValidation = { valid: true } | { valid: false; message: string };

/** Type is checked before size so an unsupported file never shows a size hint it cannot fix. */
export function validateCommentImage(file: File): CommentImageValidation {
  if (!FORMATS.some((f) => f.mime === file.type)) {
    return {
      valid: false,
      message: `JPEG, PNG, WebP, GIF만 올릴 수 있어요. 선택한 파일은 ${describeFormat(file)} 형식이에요.`,
    };
  }
  if (file.size > COMMENT_IMAGE_MAX_BYTES) {
    return {
      valid: false,
      message: `이미지는 5MB까지 올릴 수 있어요. 선택한 파일은 ${formatFileSize(file.size)}였어요.`,
    };
  }
  return { valid: true };
}

export type CommentImageState =
  | { status: 'none' }
  | { status: 'uploading'; previewUrl: string }
  | { status: 'uploaded'; previewUrl: string; path: string }
  | { status: 'failed'; previewUrl: string };

export type CommentImageAction =
  | { type: 'select'; previewUrl: string }
  | { type: 'uploaded'; path: string }
  | { type: 'failed' }
  | { type: 'remove' };

export function commentImageReducer(
  state: CommentImageState,
  action: CommentImageAction,
): CommentImageState {
  switch (action.type) {
    case 'select':
      return { status: 'uploading', previewUrl: action.previewUrl };
    case 'uploaded':
      return state.status === 'uploading'
        ? { status: 'uploaded', previewUrl: state.previewUrl, path: action.path }
        : state;
    case 'failed':
      return state.status === 'uploading'
        ? { status: 'failed', previewUrl: state.previewUrl }
        : state;
    case 'remove':
      return { status: 'none' };
  }
}

/** Text or an uploaded image is required; an in-flight or failed upload blocks submit. */
export function canSubmitComment({
  hasText,
  image,
}: {
  hasText: boolean;
  image: CommentImageState;
}): boolean {
  if (image.status === 'uploading' || image.status === 'failed') return false;
  return hasText || image.status === 'uploaded';
}

/** Path shape: {uid}/{YYYYMMDD}/{uniqueId}.{ext}. The filename is dropped (Storage rejects non-ASCII keys). */
export function buildCommentImagePath(
  uid: string,
  file: { type: string },
  now: Date,
  uniqueId: string,
): string {
  const extension = FORMATS.find((f) => f.mime === file.type)?.extension ?? 'jpg';
  const dateFolder = now.toISOString().slice(0, 10).replace(/-/g, '');
  return `${uid}/${dateFolder}/${uniqueId}.${extension}`;
}

/** True when the stored comment HTML has any text; image-only comments store an empty paragraph. */
export function hasVisibleText(contentHtml: string): boolean {
  const text = new DOMParser().parseFromString(contentHtml, 'text/html').body.textContent;
  return (text ?? '').trim() !== '';
}

/** An image-only comment has nothing editable: the edit UI cannot change the image. */
export function isImageOnly(contentHtml: string, imagePath: string | undefined): boolean {
  return !!imagePath && !hasVisibleText(contentHtml);
}
