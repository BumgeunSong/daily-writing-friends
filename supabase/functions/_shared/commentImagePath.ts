/** `{uid}/...` object path inside the comment-images bucket; rejects traversal and empty segments. */
export function isValidCommentImagePath(path: unknown): path is string {
  if (typeof path !== 'string' || path.length === 0) return false;
  const segments = path.split('/');
  return segments.length >= 2 && segments.every((s) => s !== '' && s !== '.' && s !== '..');
}
