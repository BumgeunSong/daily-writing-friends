import type { Post } from '@/post/model/Post';
import { isReadableWithoutBoardAccess } from '@/post/utils/postVisibility';
import { SupabaseNetworkError } from '@/shared/external/supabaseClient';
import { BoardPermission, type User } from '@/user/model/User';

export enum BoardAccessDenial {
  USER_NOT_FOUND = 'user-not-found',
  NO_PERMISSION = 'no-permission',
}

// 모르는 거절 사유는 권한 없음으로 본다. 둘 다 403이라 열리는 쪽으로 새지 않는다.
export const CLOSED_BOARD_ACCESS_DENIAL = BoardAccessDenial.NO_PERMISSION;

const DENIAL_MESSAGES: Record<BoardAccessDenial, string> = {
  [BoardAccessDenial.USER_NOT_FOUND]: 'User data not found',
  [BoardAccessDenial.NO_PERMISSION]: 'Access denied - insufficient board permissions',
};

const NETWORK_ERROR_MESSAGE = '네트워크 연결을 확인하고 다시 시도해주세요.';
const FALLBACK_NOT_FOUND_MESSAGE = 'Post not found';

/**
 * Decide whether the current user may read a board's detail content.
 * Returns null when access is allowed, otherwise a denial code that callers
 * convert to a 403 Response via {@link buildAccessDenialResponse}.
 *
 * Centralizing this prevents permission-string drift (e.g. accidentally
 * accepting 'admin' or rejecting 'write') from being fixed in one site
 * while another site stays broken.
 */
export function checkBoardAccess(
  userData: User | null,
  boardId: string,
): BoardAccessDenial | null {
  if (!userData) return BoardAccessDenial.USER_NOT_FOUND;
  const permission = userData.boardPermissions?.[boardId];
  if (permission !== BoardPermission.READ && permission !== BoardPermission.WRITE) {
    return BoardAccessDenial.NO_PERMISSION;
  }
  return null;
}

/**
 * 게시판 권한이 없는 회원이 글 주소로 들어왔을 때의 판정.
 * 글이 '모든 회원' 범위로 읽혔을 때만 막지 않는다. 글이 안 읽히거나(null) 그 외 범위면 권한 오류를 유지한다.
 * 같은 기수만/나만 글은 DB 뷰가 이 회원에게 행을 주지 않으므로 post는 null로 온다.
 * 이 함수는 UI 쪽 이중 확인이고, 실제 접근 통제는 DB(RLS와 posts_detail)가 한다.
 */
export function resolveAccessDenial(
  denial: BoardAccessDenial | null,
  post: Pick<Post, 'visibility'> | null,
): BoardAccessDenial | null {
  if (denial === null) return null;
  if (denial === BoardAccessDenial.NO_PERMISSION && post && isReadableWithoutBoardAccess(post.visibility)) return null;
  return denial;
}

export function buildAccessDenialResponse(denial: BoardAccessDenial): Response {
  return new Response(DENIAL_MESSAGES[denial], { status: 403 });
}

/**
 * Map a thrown value from the post detail loader to the Response that
 * react-router will hand to errorElement. Defines the loader's status-code
 * contract:
 *   - Response (already shaped, e.g. 403 from a permission check) → passthrough
 *   - SupabaseNetworkError → 503
 *   - anything else → 404
 */
export function mapPostLoaderError(error: unknown): Response {
  if (error instanceof Response) return error;
  if (error instanceof SupabaseNetworkError) {
    return new Response(NETWORK_ERROR_MESSAGE, { status: 503 });
  }
  return new Response(FALLBACK_NOT_FOUND_MESSAGE, { status: 404 });
}

/**
 * True when the loader caught something it can't classify — i.e. not an
 * intentional Response throw and not a network failure. These cases default
 * to a 404 in {@link mapPostLoaderError} but the underlying error needs to
 * reach Sentry so a real bug doesn't hide as "Post not found".
 */
export function isUnknownLoaderError(error: unknown): boolean {
  return !(error instanceof Response) && !(error instanceof SupabaseNetworkError);
}
