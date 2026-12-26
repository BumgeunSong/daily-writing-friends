import { z } from 'zod';

import type { Database } from '@/shared/external/database.types';
import { closedCatch } from '@/shared/model/closedValue';
import { BoardPermission, CLOSED_BOARD_PERMISSION, type User } from '@/user/model/User';

/**
 * The `users` columns the boundary reads. Derived from the generated schema so a
 * column rename surfaces here at compile time. `known_buddy_uid` is read only by
 * the single-user fetch, so it is not part of this projection.
 */
export type UserRow = Pick<
  Database['public']['Tables']['users']['Row'],
  | 'id'
  | 'real_name'
  | 'nickname'
  | 'email'
  | 'profile_photo_url'
  | 'bio'
  | 'phone_number'
  | 'kakao_id'
  | 'referrer'
  | 'onboarding_complete'
  | 'timezone'
>;

const boardPermissionSchema = z
  .nativeEnum(BoardPermission)
  .catch(closedCatch('BoardPermission', CLOSED_BOARD_PERMISSION));

/** Parse an untrusted `permission` text column. Unknown values close to NONE, which denies read too. */
export function parseBoardPermission(raw: string): BoardPermission {
  return boardPermissionSchema.parse(raw);
}

/** Pure projection of a `users` row onto the User domain model. */
export function mapToUser(
  row: UserRow,
  extras: {
    boardPermissions?: Record<string, BoardPermission>;
    knownBuddy?: User['knownBuddy'];
  } = {},
): User {
  return {
    uid: row.id,
    realName: row.real_name,
    nickname: row.nickname,
    email: row.email,
    profilePhotoURL: row.profile_photo_url,
    bio: row.bio,
    phoneNumber: row.phone_number,
    kakaoId: row.kakao_id,
    referrer: row.referrer,
    onboardingComplete: row.onboarding_complete ?? false,
    boardPermissions: extras.boardPermissions ?? {},
    updatedAt: null,
    knownBuddy: extras.knownBuddy,
    profile: row.timezone ? { timezone: row.timezone } : undefined,
  };
}
