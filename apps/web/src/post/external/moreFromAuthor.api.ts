import { PostVisibility } from '@/post/model/Post';
import { MORE_FROM_AUTHOR_FETCH_LIMIT, type MoreFromAuthorRow } from '@/post/utils/moreFromAuthor';
import { getSupabaseClient } from '@/shared/external/supabaseClient';

/** 본문(`content`)은 일부러 고르지 않는다. 빈 미리보기를 본문으로 대체할 수 없게 막는다. */
const MORE_FROM_AUTHOR_SELECT = 'id, board_id, title, content_preview';

/** 제목에 공백이 아닌 글자가 하나라도 있는 글만 가져온다. 거른 뒤에도 최근 글로 개수를 채우려면 서버에서 걸러야 한다. */
const NON_WHITESPACE_PATTERN = '\\S';

/**
 * 작성자의 나만 글이 아닌 글을 발행 시각 최신순으로 가져온다. 보드는 가리지 않는다.
 * `posts_feed`는 RLS를 우회하므로 보드 접근 권한은 뷰의 WHERE가 걸러 주고,
 * '나만' 글을 거르는 조건은 여기서 직접 건다.
 * Uses index: idx_posts_author_created
 */
export async function fetchMoreFromAuthorRows(authorId: string): Promise<MoreFromAuthorRow[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('posts_feed')
    .select(MORE_FROM_AUTHOR_SELECT)
    .eq('author_id', authorId)
    .neq('visibility', PostVisibility.PRIVATE)
    .filter('title', 'match', NON_WHITESPACE_PATTERN)
    .order('created_at', { ascending: false })
    .limit(MORE_FROM_AUTHOR_FETCH_LIMIT);

  if (error) throw error;

  return (data ?? []).flatMap((row) =>
    row.id && row.board_id
      ? [{ id: row.id, boardId: row.board_id, title: row.title ?? '', contentPreview: row.content_preview }]
      : [],
  );
}
