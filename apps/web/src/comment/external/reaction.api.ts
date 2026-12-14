import { err, ok, type Result } from 'neverthrow';
import type { PostgrestError } from '@supabase/supabase-js';
import type { Reaction } from '@/comment/model/Reaction';
import type { Database } from '@/shared/external/database.types';
import type { UserSummary } from '@/shared/model/UserSummary';
import { getSupabaseClient, isNetworkError, throwOnError } from '@/shared/external/supabaseClient';

type ReactionRow = Pick<
  Database['public']['Tables']['reactions']['Row'],
  'id' | 'reaction_type' | 'user_id' | 'user_name' | 'user_profile_image' | 'created_at'
>;

type BatchReactionRow = ReactionRow &
  Pick<Database['public']['Tables']['reactions']['Row'], 'comment_id'>;

const UNIQUE_VIOLATION = '23505';

const REACTION_SELECT = 'id, reaction_type, user_id, user_name, user_profile_image, created_at';

/** Pure: project a reactions row onto the domain Reaction. */
export function mapToReaction(row: ReactionRow): Reaction {
  return {
    id: row.id,
    content: row.reaction_type,
    createdAt: new Date(row.created_at),
    reactionUser: {
      userId: row.user_id,
      userName: row.user_name,
      userProfileImage: row.user_profile_image || '',
    },
  };
}

/**
 * Pure: bucket reaction rows under their comment id, seeding an empty list for
 * every requested id. Rows with a null comment_id (reply-reactions) or a comment
 * outside the requested set are skipped.
 */
export function groupReactionsByComment(
  commentIds: string[],
  rows: BatchReactionRow[],
): Map<string, Reaction[]> {
  const byComment = new Map<string, Reaction[]>();
  for (const commentId of commentIds) byComment.set(commentId, []);
  for (const row of rows) {
    if (row.comment_id === null) continue;
    byComment.get(row.comment_id)?.push(mapToReaction(row));
  }
  return byComment;
}

// Shared base for all reaction param types
interface ReactionParamsBase {
  boardId: string;
  postId: string;
  commentId: string;
}

// --- GetReactionsParams (used by useReactions.getEntityParams) ---
export interface CommentReactionsParams extends ReactionParamsBase {
  replyId?: undefined;
}

export interface ReplyReactionsParams extends ReactionParamsBase {
  replyId: string;
}

export type GetReactionsParams = CommentReactionsParams | ReplyReactionsParams;

// --- CreateReactionParams ---
export interface CreateCommentReactionParams extends ReactionParamsBase {
  replyId?: undefined;
  content: string;
  reactionUser: UserSummary;
}

export interface CreateReplyReactionParams extends ReactionParamsBase {
  replyId: string;
  content: string;
  reactionUser: UserSummary;
}

export type CreateReactionParams = CreateCommentReactionParams | CreateReplyReactionParams;

// --- DeleteReactionParams ---
export interface DeleteCommentReactionParams extends ReactionParamsBase {
  replyId?: undefined;
  reactionId: string;
}

export interface DeleteReplyReactionParams extends ReactionParamsBase {
  replyId: string;
  reactionId: string;
}

export type DeleteReactionParams = DeleteCommentReactionParams | DeleteReplyReactionParams;

export async function createReaction(params: CreateReactionParams): Promise<string> {
  const { content, reactionUser, commentId, replyId } = params;
  const supabase = getSupabaseClient();

  // Check for existing reaction (prevent duplicates)
  let existingQuery = supabase
    .from('reactions')
    .select('id')
    .eq('reaction_type', content)
    .eq('user_id', reactionUser.userId);

  if (replyId) {
    existingQuery = existingQuery.eq('reply_id', replyId);
  } else {
    existingQuery = existingQuery.eq('comment_id', commentId);
  }

  const findExistingId = async (): Promise<string | undefined> => {
    const { data } = await existingQuery.limit(1);
    return data?.[0]?.id;
  };

  const existingId = await findExistingId();
  if (existingId) return existingId;

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  const insertResult = await supabase.from('reactions').insert({
    id,
    comment_id: replyId ? null : commentId,
    reply_id: replyId || null,
    user_id: reactionUser.userId,
    user_name: reactionUser.userName,
    user_profile_image: reactionUser.userProfileImage,
    reaction_type: content,
    created_at: createdAt,
  });

  // 조회와 삽입 사이에 같은 반응이 먼저 들어간 경우(다른 기기/탭)는 이미 원하는 상태다.
  if (insertResult.error?.code === UNIQUE_VIOLATION) {
    const racedId = await findExistingId();
    if (racedId) return racedId;
  }
  throwOnError(insertResult);

  return id;
}

export async function deleteReaction(params: DeleteReactionParams): Promise<void> {
  const { reactionId } = params;
  const supabase = getSupabaseClient();
  throwOnError(await supabase.from('reactions').delete().eq('id', reactionId));
}

export async function deleteUserReaction(
  params: GetReactionsParams,
  userId: string,
  content: string
): Promise<void> {
  const supabase = getSupabaseClient();

  let q = supabase
    .from('reactions')
    .select('id')
    .eq('user_id', userId)
    .eq('reaction_type', content);

  if (params.replyId) {
    q = q.eq('reply_id', params.replyId);
  } else {
    q = q.eq('comment_id', params.commentId);
  }

  const { data } = await q.limit(1);
  if (!data || data.length === 0) return;

  throwOnError(await supabase.from('reactions').delete().eq('id', data[0].id));
}

/**
 * Failure surface of the reaction read boundary. Read functions return
 * `Result<T, ReactionFetchError>` so that any caller which forgets to handle
 * the error channel fails to compile — prevention, not detection.
 */
export type ReactionFetchError =
  | { kind: 'network' }
  | { kind: 'notFound' }
  | { kind: 'unknown'; cause: unknown };

/**
 * Narrow a PostgREST error into the reaction read error union. Network
 * classification reuses the shared `isNetworkError` so the boundary agrees with
 * the write path. `PGRST116` (no rows) is reserved for single-row reads; list
 * reads surface an empty array rather than this error.
 */
export function toReactionError(error: PostgrestError): ReactionFetchError {
  if (isNetworkError(error)) return { kind: 'network' };
  if (error.code === 'PGRST116') return { kind: 'notFound' };
  return { kind: 'unknown', cause: error };
}

export async function getReactions(
  params: GetReactionsParams,
): Promise<Result<Reaction[], ReactionFetchError>> {
  return fetchReactionsFromSupabase({
    commentId: params.commentId,
    replyId: params.replyId,
  });
}

/**
 * Fetch reactions for a comment or reply.
 * Uses index: idx_reactions_comment or idx_reactions_reply
 */
export async function fetchReactionsFromSupabase(params: {
  commentId: string;
  replyId?: string;
}): Promise<Result<Reaction[], ReactionFetchError>> {
  const supabase = getSupabaseClient();

  let q = supabase.from('reactions').select(REACTION_SELECT);

  if (params.replyId) {
    q = q.eq('reply_id', params.replyId);
  } else {
    q = q.eq('comment_id', params.commentId);
  }

  const { data, error } = await q;

  if (error) return err(toReactionError(error));
  return ok((data ?? []).map(mapToReaction));
}

/**
 * Batch-fetch reactions for multiple comments in one query.
 * Returns Map<commentId, Reaction[]> for cache seeding.
 */
export async function fetchBatchReactionsForComments(
  commentIds: string[],
): Promise<Result<Map<string, Reaction[]>, ReactionFetchError>> {
  if (commentIds.length === 0) return ok(new Map());
  const supabase = getSupabaseClient();

  const { data, error } = await supabase
    .from('reactions')
    .select(`comment_id, ${REACTION_SELECT}`)
    .in('comment_id', commentIds);

  if (error) return err(toReactionError(error));
  return ok(groupReactionsByComment(commentIds, data ?? []));
}
