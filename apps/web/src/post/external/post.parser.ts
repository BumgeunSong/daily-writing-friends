import { z } from 'zod';

import { CLOSED_POST_VISIBILITY, PostVisibility } from '@/post/model/Post';
import { closedCatch } from '@/shared/model/closedValue';

const postVisibilitySchema = z
  .nativeEnum(PostVisibility)
  .catch(closedCatch('PostVisibility', CLOSED_POST_VISIBILITY));

export const parsePostVisibility = (raw: unknown): PostVisibility => postVisibilitySchema.parse(raw);
