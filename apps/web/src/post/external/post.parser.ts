import { z } from 'zod';

import { CLOSED_POST_VISIBILITY, PostVisibility } from '@/post/model/Post';
import { parseClosed } from '@/shared/model/closedValue';

export const parsePostVisibility = parseClosed(
  'PostVisibility',
  z.nativeEnum(PostVisibility),
  CLOSED_POST_VISIBILITY,
);
