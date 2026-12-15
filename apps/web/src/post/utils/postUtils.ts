import { useQuery } from '@tanstack/react-query';
import { createTimestamp } from '@/shared/model/Timestamp';

import type { Post, ProseMirrorDoc } from '@/post/model/Post';
import { DEFAULT_POST_VISIBILITY } from '@/post/utils/postVisibility';
import type { PostVisibility } from '@/post/model/Post';
// eslint-disable-next-line no-restricted-imports -- 기존 위반: external/ 레이어로 이관 예정인 raw 접근
import { getSupabaseClient, throwOnError } from '@/shared/external/supabaseClient';
import { mapToPost } from '@/post/external/post.mapper';
import { toContentJson } from '@/shared/external/proseMirrorContentJson';

export const fetchPost = async (boardId: string, postId: string): Promise<Post | null> => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('posts_detail')
    .select('*')
    .eq('id', postId)
    .eq('board_id', boardId)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      return null;
    }
    throw error;
  }

  return mapToPost(data);
};

export const usePostTitle = (boardId: string, postId: string) => {
  return useQuery(['postTitle', boardId, postId], async () => {
    const post = await fetchPost(boardId, postId);
    return post?.title;
  });
};

export interface CreatePostInput {
  boardId: string;
  title: string;
  content: string;
  authorId: string;
  authorName: string;
  visibility?: PostVisibility;
  contentJson?: ProseMirrorDoc;
}

export async function createPost({
  boardId,
  title,
  content,
  authorId,
  authorName,
  visibility,
  contentJson,
}: CreatePostInput): Promise<Post> {
  const supabase = getSupabaseClient();
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  const thumbnailImageURL = extractFirstImageUrl(content);

  const insertData = {
    id,
    board_id: boardId,
    author_id: authorId,
    author_name: authorName,
    title,
    content,
    thumbnail_image_url: thumbnailImageURL || null,
    visibility: visibility ?? DEFAULT_POST_VISIBILITY,
    count_of_comments: 0,
    count_of_replies: 0,
    count_of_likes: 0,
    engagement_score: 0,
    created_at: createdAt,
    ...(contentJson !== undefined ? { content_json: toContentJson(contentJson) } : {}),
  };

  throwOnError(await supabase.from('posts').insert(insertData));

  const post: Post = {
    id,
    boardId,
    title,
    content,
    thumbnailImageURL,
    authorId,
    authorName,
    countOfComments: 0,
    countOfReplies: 0,
    countOfLikes: 0,
    createdAt: createTimestamp(new Date(createdAt)),
    visibility: visibility ?? DEFAULT_POST_VISIBILITY,
  };

  if (contentJson !== undefined) {
    post.contentJson = contentJson;
  }

  return post;
}

export interface UpdatePostInput {
  postId: string;
  title: string;
  content: string;
  contentJson?: ProseMirrorDoc;
  /** 생략하면 공개 범위를 바꾸지 않는다. */
  visibility?: PostVisibility;
}

export const updatePost = async ({
  postId,
  title,
  content,
  contentJson,
  visibility,
}: UpdatePostInput): Promise<void> => {
  const supabase = getSupabaseClient();
  const updatedAt = new Date().toISOString();

  const supabaseData = {
    title,
    content,
    thumbnail_image_url: extractFirstImageUrl(content) || null,
    updated_at: updatedAt,
    ...(visibility !== undefined ? { visibility } : {}),
    ...(contentJson !== undefined ? { content_json: toContentJson(contentJson) } : {}),
  };

  throwOnError(await supabase.from('posts').update(supabaseData).eq('id', postId));
};

export const fetchAdjacentPosts = async (boardId: string, currentPostId: string) => {
  const supabase = getSupabaseClient();

  const { data: currentPost, error: currentError } = await supabase
    .from('posts_feed')
    .select('created_at')
    .eq('id', currentPostId)
    .single();

  if (currentError || !currentPost) {
    console.error('Error fetching current post for adjacent lookup:', currentError);
    return { prevPost: null, nextPost: null };
  }

  const [prevResult, nextResult] = await Promise.all([
    supabase
      .from('posts_feed')
      .select('id')
      .eq('board_id', boardId)
      .lt('created_at', currentPost.created_at)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('posts_feed')
      .select('id')
      .eq('board_id', boardId)
      .gt('created_at', currentPost.created_at)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);

  return {
    prevPost: prevResult.data?.id ?? null,
    nextPost: nextResult.data?.id ?? null,
  };
};

export const extractFirstImageUrl = (content: string): string | null => {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(content, 'text/html');
    const firstImage = doc.querySelector('img');
    return firstImage?.src || null;
  } catch (error) {
    console.error('Error extracting image URL:', error);
    return null;
  }
};
