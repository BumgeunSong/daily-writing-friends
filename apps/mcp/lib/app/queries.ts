import type { SupabaseClient } from '@supabase/supabase-js';
import { extractPreview } from './preview';

export interface PostMetadata {
  id: string;
  title: string;
  preview: string;
  boardTitle: string;
  authorName: string;
  createdAt: string;
  engagementScore: number;
}

export interface PostContent {
  id: string;
  title: string;
  content: string;
  boardTitle: string;
  authorName: string;
  createdAt: string;
  engagementScore: number;
}

/** mine은 내 글만, boards는 참여한 기수 전체. */
export type PostScope = 'mine' | 'boards';

interface PostRow {
  id: string;
  title: string;
  content: string;
  author_name: string;
  created_at: string;
  engagement_score: number;
  boards: { title: string } | { title: string }[] | null;
}

const LIST_COLUMNS =
  'id, title, content, author_name, created_at, engagement_score, board_id, boards(title)';

function boardTitleOf(row: PostRow): string {
  const board = Array.isArray(row.boards) ? row.boards[0] : row.boards;
  return board?.title ?? '';
}

function toMetadata(row: PostRow): PostMetadata {
  return {
    id: row.id,
    title: row.title,
    preview: extractPreview(row.content),
    boardTitle: boardTitleOf(row),
    authorName: row.author_name,
    createdAt: row.created_at,
    engagementScore: row.engagement_score,
  };
}

/** 빈 제목 글은 목록에서 뺀다. 공백만 있는 제목까지 코드에서 거른다. */
function hasTitle(post: PostMetadata): boolean {
  return post.title.trim().length > 0;
}

/**
 * PostgREST는 패턴 안의 *를 %로 바꾸고 이스케이프할 방법이 없다. *로 전체 검색이 되지 않도록 *는 버린다.
 */
function escapeLike(text: string): string {
  return text.replace(/\*/g, '').replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * PostgREST or() 필터 안에 넣을 값으로 바꾼다.
 * 쉼표, 괄호가 필터 문법을 깨거나 조건을 덧붙이지 못하게 큰따옴표로 감싼다.
 * 따옴표 안에서는 \\와 "만 이스케이프하면 된다.
 */
export function toIlikeFilterValue(keyword: string): string {
  const quoted = escapeLike(keyword).replace(/[\\"]/g, (c) => `\\${c}`);
  return `"%${quoted}%"`;
}

async function findBoardIds(supabase: SupabaseClient, boardTitle: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('boards')
    .select('id')
    .ilike('title', `%${escapeLike(boardTitle)}%`);
  if (error) throw new Error(`Failed to look up boards: ${error.message}`);
  return (data ?? []).map((b) => b.id);
}

/** 내가 읽기 권한을 가진 기수. RLS가 아니라 이 목록이 "참여한 기수" 범위를 정한다. */
async function findJoinedBoardIds(supabase: SupabaseClient, userId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('user_board_permissions')
    .select('board_id')
    .eq('user_id', userId)
    .in('permission', ['read', 'write']);
  if (error) throw new Error(`Failed to look up joined boards: ${error.message}`);
  return (data ?? []).map((row) => row.board_id as string);
}

interface ListOptions {
  scope?: PostScope;
  board?: string;
  author?: string;
  keyword?: string;
  onlyEngaged?: boolean;
  sort?: 'recent' | 'engagement';
  limit: number;
  offset?: number;
}

async function listPosts(
  supabase: SupabaseClient,
  userId: string,
  options: ListOptions
): Promise<PostMetadata[]> {
  const { scope = 'mine', board, author, keyword, onlyEngaged, sort = 'recent', limit, offset = 0 } =
    options;

  let query = supabase.from('posts').select(LIST_COLUMNS).neq('title', '');

  if (scope === 'mine') query = query.eq('author_id', userId);
  if (author) {
    query = query.ilike('author_name', `%${escapeLike(author)}%`);
  }
  if (keyword) {
    // *만 있는 검색어처럼 비워지는 경우는 아무것도 찾지 않는다.
    if (escapeLike(keyword).trim() === '') return [];
    const value = toIlikeFilterValue(keyword);
    query = query.or(`title.ilike.${value},content.ilike.${value}`);
  }
  if (onlyEngaged) query = query.gt('engagement_score', 0);

  // '모든 회원' 글은 RLS가 다른 기수 글도 읽게 해 준다. 그래서 목록과 검색은 RLS에 기대지 않고
  // 참여한 기수로 직접 좁힌다. 다른 기수의 글은 get_post_content로 id를 알 때만 읽힌다.
  let allowedBoardIds: string[] | null = null;
  if (scope === 'boards') allowedBoardIds = await findJoinedBoardIds(supabase, userId);

  if (board) {
    const matched = await findBoardIds(supabase, board);
    allowedBoardIds = allowedBoardIds ? matched.filter((id) => allowedBoardIds!.includes(id)) : matched;
  }

  if (allowedBoardIds) {
    // 일치하는 기수가 없으면 필터를 무시하지 않고 빈 결과를 돌려준다.
    if (allowedBoardIds.length === 0) return [];
    query = query.in('board_id', allowedBoardIds);
  }

  query =
    sort === 'engagement'
      ? query.order('engagement_score', { ascending: false }).order('created_at', { ascending: false })
      : query.order('created_at', { ascending: false });

  const { data, error } = await query.range(offset, offset + limit - 1);
  if (error) throw new Error(`Failed to fetch posts: ${error.message}`);

  return ((data ?? []) as unknown as PostRow[]).map(toMetadata).filter(hasTitle);
}

export function getMyPosts(
  supabase: SupabaseClient,
  userId: string,
  options: { board?: string; limit: number; offset: number }
) {
  return listPosts(supabase, userId, { ...options, scope: 'mine' });
}

export function getBoardPosts(
  supabase: SupabaseClient,
  userId: string,
  options: { board?: string; author?: string; limit: number; offset: number }
) {
  return listPosts(supabase, userId, { ...options, scope: 'boards' });
}

export function getBestPosts(
  supabase: SupabaseClient,
  userId: string,
  options: { scope: PostScope; board?: string; limit: number }
) {
  return listPosts(supabase, userId, { ...options, onlyEngaged: true, sort: 'engagement' });
}

export function searchPosts(
  supabase: SupabaseClient,
  userId: string,
  keyword: string,
  options: { scope: PostScope; limit: number }
) {
  return listPosts(supabase, userId, { ...options, keyword });
}

/**
 * 글 한 편. RLS를 그대로 따른다. 다른 기수의 '모든 회원' 글도 읽힌다.
 * 읽기를 허용하지 않는 글(다른 기수의 '같은 기수만' 글, 남의 '나만' 글)은 없는 글과 똑같이 null이다.
 */
export async function getPostContent(
  supabase: SupabaseClient,
  postId: string
): Promise<PostContent | null> {
  const { data, error } = await supabase
    .from('posts')
    .select(LIST_COLUMNS)
    .eq('id', postId)
    .maybeSingle();

  if (error) throw new Error(`Failed to fetch post: ${error.message}`);
  if (!data) return null;

  const row = data as unknown as PostRow;
  return { ...toMetadata(row), content: row.content };
}
