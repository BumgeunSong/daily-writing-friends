import { http, HttpResponse } from 'msw';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';
const BLOCKS_URL = `${SUPABASE_URL}/rest/v1/blocks`;

interface BlocksHandlerOptions {
  /** 나를 차단한 사용자 id (`select=blocker_id`로 조회하는 `useBlockedByUsers`). */
  blockerIds?: string[];
  /** 내가 차단한 사용자 id (`select=blocked_id`로 조회하는 `useBlockedUsers`). */
  blockedIds?: string[];
}

/**
 * MSW handler for the `blocks` table. Dispatches on the projected column so each
 * direction of the relation is served separately.
 * Default behavior: both lists empty.
 */
export function blocksHandler({ blockerIds = [], blockedIds = [] }: BlocksHandlerOptions = {}) {
  return http.get(BLOCKS_URL, ({ request }) => {
    const select = new URL(request.url).searchParams.get('select');
    if (select === 'blocked_id') {
      return HttpResponse.json(blockedIds.map((blocked_id) => ({ blocked_id })));
    }
    return HttpResponse.json(blockerIds.map((blocker_id) => ({ blocker_id })));
  });
}
