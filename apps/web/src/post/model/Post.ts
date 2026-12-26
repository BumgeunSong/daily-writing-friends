import type { FirebaseTimestamp } from '@/shared/model/Timestamp';
import type { ProseMirrorDoc } from '@/shared/model/ProseMirror';

// ProseMirror types moved to a feature-neutral home; re-exported here so
// existing `@/post/model/Post` importers keep working.
export type { ProseMirrorDoc, ProseMirrorNode, ProseMirrorMark } from '@/shared/model/ProseMirror';

export interface Post {
  id: string;
  boardId: string;
  title: string;
  content: string;
  contentPreview?: string | null;
  contentJson?: ProseMirrorDoc; // ProseMirror JSON document for TipTap editor
  thumbnailImageURL: string | null;
  authorId: string;
  authorName: string;
  createdAt: FirebaseTimestamp;
  countOfComments: number;
  countOfReplies: number;
  countOfLikes: number;
  engagementScore?: number;
  updatedAt?: FirebaseTimestamp;
  weekDaysFromFirstDay?: number;
  visibility: PostVisibility;
  authorProfileImageURL?: string;
  /** 매글푸들 공지 글일 때만 있다. 판별 기준은 작성자(매글푸들)다. */
  notice?: PostNotice;
}

export interface PostNotice {
  /** pin된 시각. null이면 pin하지 않은 공지로 일반 글 사이에 섞인다. */
  pinnedAt: Date | null;
  badge: string | null;
  cta: { label: string; url: string } | null;
}

/** 값은 DB `posts.visibility`와 같다. */
export enum PostVisibility {
  /** 모든 회원: 로그인한 모든 회원이 읽는다. 댓글과 좋아요는 게시판 멤버만 쓴다. */
  MEMBERS = 'members',
  /** 같은 기수만: 그 게시판 권한이 있는 회원만 읽는다. 기본값. */
  BOARD = 'board',
  /** 나만: 작성자만 본문을 읽는다. */
  PRIVATE = 'private',
}

// 보여야 할 글이 숨는 것은 복구되지만, 숨겨야 할 글이 공개되는 것은 되돌릴 수 없다.
export const CLOSED_POST_VISIBILITY = PostVisibility.PRIVATE;
