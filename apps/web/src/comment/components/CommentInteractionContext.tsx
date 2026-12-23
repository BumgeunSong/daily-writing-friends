import { createContext, useContext } from 'react';

/**
 * 이 글에 댓글, 답글, 반응을 쓸 수 있는가. 게시판 권한이 없는 회원이 '모든 회원' 글을 읽을 때만 false다.
 * 기본값이 true라서 Provider 밖(미리보기, 테스트)에서는 기존과 똑같이 동작한다.
 */
const CommentInteractionContext = createContext(true);

export const CommentInteractionProvider = CommentInteractionContext.Provider;

export function useCanInteractWithComments(): boolean {
  return useContext(CommentInteractionContext);
}
