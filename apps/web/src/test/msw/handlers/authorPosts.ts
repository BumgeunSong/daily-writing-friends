import { http, HttpResponse } from 'msw';
import type { PostRow } from '@/test/fixtures/post';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';
const POSTS_FEED_URL = `${SUPABASE_URL}/rest/v1/posts_feed`;

const SUPPORTED_FILTER_PARAMS = new Set(['select', 'author_id', 'visibility', 'title', 'order', 'limit']);

export interface AuthorPostsHandlerOptions {
  /** 서버에 있는 모든 글(비공개 포함). 핸들러가 요청의 필터를 실제로 적용해 돌려준다. */
  posts: PostRow[];
  onRequest?: (url: URL) => void;
}

function fail(message: string) {
  return HttpResponse.json({ message: `authorPostsHandler: ${message}` }, { status: 500 });
}

function eqValue(url: URL, param: string): string | null {
  const raw = url.searchParams.get(param);
  return raw?.startsWith('eq.') ? raw.slice('eq.'.length) : null;
}

/** `visibility=eq.<v>` 또는 `visibility=neq.<v>`를 글에 적용하는 판정 함수로 바꾼다. */
function visibilityPredicate(url: URL): ((value: string) => boolean) | null {
  const raw = url.searchParams.get('visibility');
  if (raw?.startsWith('eq.')) return (value) => value === raw.slice('eq.'.length);
  if (raw?.startsWith('neq.')) return (value) => value !== raw.slice('neq.'.length);
  return null;
}

/**
 * 작성자 글 목록 질의(`author_id=eq.` + `visibility=eq.|neq.` + `title=match.` + `order=created_at.desc` + `limit`)만
 * 흉내 낸다. 이 필터들이 하나라도 빠지거나 모르는 필터가 오면 전체를 돌려주지 않고 실패시켜,
 * 서버 필터가 빠진 회귀를 테스트가 잡도록 한다. 보드 접근 권한은 DB 뷰의 몫이라 여기서 재현하지 않는다.
 */
export function authorPostsHandler({ posts, onRequest }: AuthorPostsHandlerOptions) {
  return http.get(POSTS_FEED_URL, ({ request }) => {
    const url = new URL(request.url);
    onRequest?.(url);

    for (const key of url.searchParams.keys()) {
      if (!SUPPORTED_FILTER_PARAMS.has(key)) return fail(`unsupported param "${key}"`);
    }
    if (url.searchParams.get('order') !== 'created_at.desc') return fail('order must be created_at.desc');

    const authorId = eqValue(url, 'author_id');
    if (authorId === null) return fail('author_id=eq.<id> is required');
    const matchesVisibility = visibilityPredicate(url);
    if (matchesVisibility === null) return fail('visibility=eq.<value> or neq.<value> is required');
    const titlePattern = url.searchParams.get('title')?.startsWith('match.')
      ? new RegExp(url.searchParams.get('title')!.slice('match.'.length))
      : null;
    if (titlePattern === null) return fail('title=match.<regex> is required');
    const limit = Number(url.searchParams.get('limit'));
    if (!Number.isInteger(limit) || limit <= 0) return fail('limit is required');

    const matched = posts
      .filter((post) => post.author_id === authorId)
      .filter((post) => matchesVisibility(post.visibility))
      .filter((post) => titlePattern.test(post.title))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
    return HttpResponse.json(matched);
  });
}

export function authorPostsErrorHandler() {
  return http.get(POSTS_FEED_URL, () => HttpResponse.json({ message: 'boom' }, { status: 500 }));
}
