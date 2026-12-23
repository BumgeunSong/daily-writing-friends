import { PostVisibility } from '@/post/model/Post';

const POST_VISIBILITY_VALUES: readonly string[] = Object.values(PostVisibility);

export function isPostVisibility(raw: unknown): raw is PostVisibility {
  return typeof raw === 'string' && POST_VISIBILITY_VALUES.includes(raw);
}

export const DEFAULT_POST_VISIBILITY = PostVisibility.BOARD;

/** 선택지를 넓은 범위부터 보여 주는 순서. */
export const POST_VISIBILITY_ORDER: readonly PostVisibility[] = [
  PostVisibility.MEMBERS,
  PostVisibility.BOARD,
  PostVisibility.PRIVATE,
];

export interface PostVisibilityCopy {
  label: string;
  /** 작성과 수정 화면의 선택지 아래 한 줄 설명. */
  optionDescription: string;
  /** 글 상세 화면의 아이콘 설명. 읽는 사람 기준이다. */
  readerDescription: string;
}

export const POST_VISIBILITY_COPY: Record<PostVisibility, PostVisibilityCopy> = {
  [PostVisibility.MEMBERS]: {
    label: '모든 회원',
    optionDescription: '로그인한 모든 회원이 읽을 수 있어요',
    readerDescription: '로그인한 모든 회원이 볼 수 있어요',
  },
  [PostVisibility.BOARD]: {
    label: '같은 기수만',
    optionDescription: '같은 기수 회원만 읽을 수 있어요',
    readerDescription: '같은 기수 회원만 볼 수 있어요',
  },
  [PostVisibility.PRIVATE]: {
    label: '나만',
    optionDescription: '나만 볼 수 있어요',
    readerDescription: '나만 볼 수 있어요',
  },
};

/** 'private'에서 더 넓은 범위로 바꿀 때만 사용자에게 확인을 받는다. */
export function requiresWidenConfirmation(from: PostVisibility, to: PostVisibility): boolean {
  return from === PostVisibility.PRIVATE && to !== PostVisibility.PRIVATE;
}

/** 게시판 권한이 없어도 글 주소로 읽을 수 있는 범위인가. */
export function isReadableWithoutBoardAccess(visibility: PostVisibility): boolean {
  return visibility === PostVisibility.MEMBERS;
}

/**
 * 댓글, 답글, 좋아요를 쓸 수 있는가. DB 정책(can_interact_with_post)과 같은 규칙이다.
 * 공개 범위와 무관하게 작성자나 게시판 멤버만 쓴다.
 */
export function canParticipateInPost(params: { isAuthor: boolean; hasBoardAccess: boolean }): boolean {
  return params.isAuthor || params.hasBoardAccess;
}
