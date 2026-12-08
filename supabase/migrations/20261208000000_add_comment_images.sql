-- Comment / reply image attachment (1 image per comment or reply).
--
-- Storage: a dedicated public `comment-images` bucket, same `{uid}/...` path rule as
-- the other image buckets. Unlike them it also allows GIF and caps at 5MB, and the
-- owner may DELETE their own object while no comment/reply references it, so the
-- client can discard an upload the user removed or never submitted.
--
-- Data: comments/replies store the object path (not a URL). The bucket is public, so the
-- client derives the URL from the path. The path must live under the author's own folder.
--
-- Cleanup of posted images: deleting a comment/reply (directly, or by cascade from a
-- comment or post) fires an AFTER DELETE trigger that asks the delete-comment-image
-- edge function to remove the file (service_role; storage objects cannot be removed
-- by plain SQL without leaving the file bytes behind).
--
-- Deploy order: apply this migration, then deploy the delete-comment-image function.
-- Until the function exists the trigger's HTTP call 404s harmlessly (pg_net is async).

ALTER TABLE public.comments ADD COLUMN IF NOT EXISTS image_path TEXT;
ALTER TABLE public.replies  ADD COLUMN IF NOT EXISTS image_path TEXT;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'comment-images', 'comment-images', true, 5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Users can upload comment images to their own folder" ON storage.objects;
CREATE POLICY "Users can upload comment images to their own folder"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'comment-images'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

-- Storage's remove() reads the row before deleting it, so DELETE alone is a silent no-op:
-- the owner needs SELECT on their own folder too. Reads of the files themselves go through
-- the public bucket URL and do not use this policy.
DROP POLICY IF EXISTS "Users can read their own comment images" ON storage.objects;
CREATE POLICY "Users can read their own comment images"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'comment-images'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

-- Owner may remove an unsubmitted upload. Once a comment/reply references the file the
-- policy no longer matches, so a posted image cannot be removed behind its comment.
DROP POLICY IF EXISTS "Users can delete their unreferenced comment images" ON storage.objects;
CREATE POLICY "Users can delete their unreferenced comment images"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'comment-images'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND NOT EXISTS (SELECT 1 FROM public.comments c WHERE c.image_path = name)
    AND NOT EXISTS (SELECT 1 FROM public.replies r WHERE r.image_path = name)
  );

-- Own folder, and no traversal/empty/dot segments (same rule as the delete function's
-- isValidCommentImagePath): a path like `{uid}/../{other}/x.png` must not pass.
ALTER TABLE public.comments DROP CONSTRAINT IF EXISTS comments_image_path_own_folder;
ALTER TABLE public.comments
  ADD CONSTRAINT comments_image_path_own_folder
  CHECK (
    image_path IS NULL OR (
      image_path LIKE user_id || '/%'
      AND image_path !~ '(^|/)\.{1,2}(/|$)'
      AND image_path !~ '//'
      AND image_path !~ '/$'
    )
  );
ALTER TABLE public.replies DROP CONSTRAINT IF EXISTS replies_image_path_own_folder;
ALTER TABLE public.replies
  ADD CONSTRAINT replies_image_path_own_folder
  CHECK (
    image_path IS NULL OR (
      image_path LIKE user_id || '/%'
      AND image_path !~ '(^|/)\.{1,2}(/|$)'
      AND image_path !~ '//'
      AND image_path !~ '/$'
    )
  );

-- One file, one comment/reply: deleting a row removes its file, so a shared path would
-- break the other row's image.
CREATE UNIQUE INDEX IF NOT EXISTS comments_image_path_key
  ON public.comments (image_path) WHERE image_path IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS replies_image_path_key
  ON public.replies (image_path) WHERE image_path IS NOT NULL;

-- On insert the referenced object must exist in the bucket and must not already be used by
-- the other table (the unique indexes only cover one table each).
CREATE OR REPLACE FUNCTION public.validate_new_image_path() RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public, storage
AS $$
BEGIN
  IF NEW.image_path IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.objects WHERE bucket_id = 'comment-images' AND name = NEW.image_path
  ) THEN
    RAISE EXCEPTION 'image_path does not exist in comment-images';
  END IF;
  IF EXISTS (SELECT 1 FROM public.comments WHERE image_path = NEW.image_path)
     OR EXISTS (SELECT 1 FROM public.replies WHERE image_path = NEW.image_path) THEN
    RAISE EXCEPTION 'image_path is already used';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.validate_new_image_path() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS comments_validate_image_path ON public.comments;
CREATE TRIGGER comments_validate_image_path
  BEFORE INSERT ON public.comments
  FOR EACH ROW WHEN (NEW.image_path IS NOT NULL)
  EXECUTE FUNCTION public.validate_new_image_path();

DROP TRIGGER IF EXISTS replies_validate_image_path ON public.replies;
CREATE TRIGGER replies_validate_image_path
  BEFORE INSERT ON public.replies
  FOR EACH ROW WHEN (NEW.image_path IS NOT NULL)
  EXECUTE FUNCTION public.validate_new_image_path();

-- Posted images are immutable: the edit UI has no image control, and the API must not
-- offer one either.
CREATE OR REPLACE FUNCTION public.prevent_image_path_change() RETURNS TRIGGER
SET search_path = public
AS $$
BEGIN
  IF NEW.image_path IS DISTINCT FROM OLD.image_path THEN
    RAISE EXCEPTION 'image_path cannot be changed after creation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS comments_prevent_image_path_change ON public.comments;
CREATE TRIGGER comments_prevent_image_path_change
  BEFORE UPDATE OF image_path ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_image_path_change();

DROP TRIGGER IF EXISTS replies_prevent_image_path_change ON public.replies;
CREATE TRIGGER replies_prevent_image_path_change
  BEFORE UPDATE OF image_path ON public.replies
  FOR EACH ROW EXECUTE FUNCTION public.prevent_image_path_change();

CREATE OR REPLACE FUNCTION public.delete_comment_image_file() RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM net.http_post(
    url := get_app_config('edge_function_url') || '/delete-comment-image',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || get_app_config('service_role_key')
    ),
    body := jsonb_build_object('image_path', OLD.image_path)
  );
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.delete_comment_image_file() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS comments_delete_image_file ON public.comments;
CREATE TRIGGER comments_delete_image_file
  AFTER DELETE ON public.comments
  FOR EACH ROW WHEN (OLD.image_path IS NOT NULL)
  EXECUTE FUNCTION public.delete_comment_image_file();

DROP TRIGGER IF EXISTS replies_delete_image_file ON public.replies;
CREATE TRIGGER replies_delete_image_file
  AFTER DELETE ON public.replies
  FOR EACH ROW WHEN (OLD.image_path IS NOT NULL)
  EXECUTE FUNCTION public.delete_comment_image_file();
