import { postVisibility } from '@/post/model/post.closedValues';

/**
 * DB 행의 `visibility`를 `PostVisibility`로 만든다. 모르는 값은 PRIVATE로 닫고 보고한다.
 * 결정 값 레지스트리(`post.closedValues.ts`)가 판정 한 곳이다.
 */
export const parsePostVisibility = postVisibility.parse;
