import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isValidCommentImagePath } from '../_shared/commentImagePath.ts';

const BUCKET = 'comment-images';

serve(async (req) => {
  try {
    // Called only by DB triggers via pg_net with a service_role JWT; the gateway
    // verifies the JWT and this rejects end-user JWTs.
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    try {
      const claims: unknown = JSON.parse(atob(token.split('.')[1]));
      if (
        typeof claims !== 'object' ||
        claims === null ||
        (claims as { role?: unknown }).role !== 'service_role'
      ) {
        return new Response('Forbidden', { status: 403 });
      }
    } catch {
      return new Response('Forbidden', { status: 403 });
    }

    const { image_path } = await req.json();
    if (!isValidCommentImagePath(image_path)) {
      return new Response('Invalid image_path', { status: 400 });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );
    const { error } = await supabase.storage.from(BUCKET).remove([image_path]);
    if (error) {
      console.error('Failed to remove comment image:', image_path, error);
      return new Response(JSON.stringify({ status: 'error' }), { status: 500 });
    }
    return new Response(JSON.stringify({ status: 'deleted' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('delete-comment-image error:', error);
    return new Response(JSON.stringify({ status: 'error' }), { status: 500 });
  }
});
