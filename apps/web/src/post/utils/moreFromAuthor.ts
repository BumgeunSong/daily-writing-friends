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
  /** 독자와 차단 관계(어느 방향이든)에 있는 사용자 id 목록. 작성자가 여기 있으면 섹션을 비운다. */
  blockedAuthorIds: string[];
}

function toExcerpt(contentPreview: string | null): string | null {
  if (!contentPreview) return null;
  const plainText = extractPlainText(contentPreview);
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
  blockedAuthorIds,
}: SelectMoreFromAuthorCardsInput): MoreFromAuthorCard[] {
  if (blockedAuthorIds.includes(authorId)) return [];

  return rows
    .filter((row) => row.id !== currentPostId)
    .slice(0, MORE_FROM_AUTHOR_LIMIT)
    .map(toCard);
}
