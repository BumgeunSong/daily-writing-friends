import { getSupabaseClient } from '@/shared/external/supabaseClient';

export type ImageBucket = 'post-images' | 'profile-photos' | 'feedback-screenshots' | 'comment-images';

interface UploadImageParams {
  bucket: ImageBucket;
  path: string;
  file: Blob;
  contentType: string;
  cacheControl?: string;
}

const DEFAULT_CACHE_CONTROL_SECONDS = '31536000';

/**
 * Upload an image to a Supabase Storage bucket and return its public URL.
 * Object paths must start with the caller's auth uid (enforced by RLS); the bucket is
 * append-only, so `upsert` stays off and every upload needs a fresh path.
 */
export async function uploadImage({
  bucket,
  path,
  file,
  contentType,
  cacheControl = DEFAULT_CACHE_CONTROL_SECONDS,
}: UploadImageParams): Promise<string> {
  const storage = getSupabaseClient().storage.from(bucket);
  const { error } = await storage.upload(path, file, { contentType, cacheControl, upsert: false });
  if (error) throw error;
  return storage.getPublicUrl(path).data.publicUrl;
}

/** Public URL of an object that is already stored; no network call. */
export function getPublicImageUrl(bucket: ImageBucket, path: string): string {
  return getSupabaseClient().storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

/** Best-effort removal of an object; RLS only lets the owner remove files no comment references. */
export async function removeImage(bucket: ImageBucket, path: string): Promise<void> {
  const { data, error } = await getSupabaseClient().storage.from(bucket).remove([path]);
  if (error) throw error;
  // Storage answers a row the policies hide (or a missing row) with an empty list, not an error.
  if (!data || data.length === 0) throw new Error(`Image not removed: ${bucket}/${path}`);
}

export async function getCurrentUserId(): Promise<string> {
  const { data, error } = await getSupabaseClient().auth.getSession();
  if (error) throw error;
  const uid = data.session?.user.id;
  if (!uid) throw new Error('로그인이 필요합니다.');
  return uid;
}
