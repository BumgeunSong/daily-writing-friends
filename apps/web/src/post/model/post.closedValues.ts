import { z } from 'zod';

import { defineClosedValue } from '@/shared/model/closedValue';

import { PostVisibility } from './Post';

/**
 * 가시성은 접근 제어 값이다. 모르는 값은 PRIVATE로 닫는다.
 * 보여야 할 글이 숨는 것은 복구되지만, 숨겨야 할 글이 공개되는 것은 되돌릴 수 없다.
 */
export const postVisibility = defineClosedValue({
  name: 'PostVisibility',
  schema: z.nativeEnum(PostVisibility),
  closedValue: PostVisibility.PRIVATE,
  acceptedInputs: [
    ['members', PostVisibility.MEMBERS],
    ['board', PostVisibility.BOARD],
    ['private', PostVisibility.PRIVATE],
  ],
});

export const closedValues = [postVisibility];
