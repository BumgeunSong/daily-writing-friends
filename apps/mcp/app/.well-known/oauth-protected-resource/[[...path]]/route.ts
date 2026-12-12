import { metadataCorsOptionsRequestHandler, protectedResourceHandler } from 'mcp-handler';
import { getSupabaseAuthIssuer } from '@/lib/app/supabase';

// RFC 9728. 클라이언트는 /.well-known/oauth-protected-resource 또는
// /.well-known/oauth-protected-resource/api/mcp 로 찾아온다. 둘 다 이 라우트가 받는다.
function handler(req: Request) {
  return protectedResourceHandler({ authServerUrls: [getSupabaseAuthIssuer()] })(req);
}

export { handler as GET };
export const OPTIONS = metadataCorsOptionsRequestHandler();
