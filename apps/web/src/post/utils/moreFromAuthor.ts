import { extractPlainText } from '@/shared/content/contentUtils';

export const MORE_FROM_AUTHOR_LIMIT = 3;

/** 서버가 현재 글을 못 거르므로, 현재 글이 섞여 있어도 3개를 채우도록 하나 더 받는다. */
export const MORE_FROM_AUTHOR_FETCH_LIMIT = MORE_FROM_AUTHOR_LIMIT + 1;

export interface MoreFromAuthorRow {
  id: string;
  boardId: string;
  title: string;
  contentPreview: string | null;
}

export interface MoreFromAuthorCard {
  postId: string;
  boardId: string;
  title: string;
  /** 본문으로 대체하지 않는다. 미리보기가 비면 null이고 제목만 보여준다. */
  excerpt: string | null;
}

interface SelectMoreFromAuthorCardsInput {
  /** 작성자의 공개 글, 발행 시각 최신순. */
  rows: MoreFromAuthorRow[];
  currentPostId: string;
  authorId: string;
  /** 독자가 차단한 사용자 id 목록. 작성자가 여기 있으면 섹션을 비운다. */
  blockedUserIds: string[];
}

/** posts.content_preview는 `left(content, 500)`이라 이 길이에서만 끊긴 파편이 생긴다. */
const CONTENT_PREVIEW_MAX_LENGTH = 500;
const DANGLING_TAG_AT_END = /<[^>]*$/;
const DANGLING_ENTITY_AT_END = /&#?[a-zA-Z0-9]*$/;

/**
 * `content_preview`는 본문 앞 500자를 그대로 잘라 만들어 태그나 엔티티 중간에서 끊길 수 있다.
 * 완결된 HTML에서는 `<`와 `&`가 항상 이스케이프되므로 끝에 남은 `<…`/`&…`는 파편이다.
 * 같은 변환을 쓰는 복사 핸들러는 완결된 HTML만 받으므로 이 처리는 여기에만 둔다.
 * 레거시 평문 본문은 `<`나 `&`가 이스케이프되지 않은 채 들어 있으므로, 잘렸을 가능성이 있는
 * 최대 길이일 때만 파편으로 취급한다(`Q&A`, `a < b`를 지우지 않는다).
 */
function dropTruncatedFragmentAtEnd(contentPreview: string): string {
  if (contentPreview.length < CONTENT_PREVIEW_MAX_LENGTH) return contentPreview;
  return contentPreview.replace(DANGLING_TAG_AT_END, '').replace(DANGLING_ENTITY_AT_END, '');
}

/** 제목이 비었거나 공백뿐이면 이름 없는 링크가 되므로 카드로 쓰지 않는다. */
function hasTitle(title: string): boolean {
  return title.trim() !== '';
}

function toExcerpt(contentPreview: string | null): string | null {
  if (!contentPreview) return null;
  const plainText = extractPlainText(dropTruncatedFragmentAtEnd(contentPreview));
  return plainText === '' ? null : plainText;
}

function toCard(row: MoreFromAuthorRow): MoreFromAuthorCard {
  return {
    postId: row.id,
    boardId: row.boardId,
    title: row.title,
    excerpt: toExcerpt(row.contentPreview),
  };
}

export function selectMoreFromAuthorCards({
  rows,
  currentPostId,
  authorId,
  blockedUserIds,
}: SelectMoreFromAuthorCardsInput): MoreFromAuthorCard[] {
  if (blockedUserIds.includes(authorId)) return [];

  return rows
    .filter((row) => row.id !== currentPostId)
    .filter((row) => hasTitle(row.title))
    .slice(0, MORE_FROM_AUTHOR_LIMIT)
    .map(toCard);
}
