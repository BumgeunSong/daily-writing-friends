// src/types/User.ts
import type { FirebaseTimestamp } from '@/shared/model/Timestamp';

/** READ와 WRITE의 값은 DB `user_board_permissions.permission`과 같다. NONE은 DB에 저장하지 않는다. */
export enum BoardPermission {
  NONE = 'none',
  READ = 'read',
  WRITE = 'write',
}

// 권한이 틀려 열리는 것은 되돌릴 수 없지만, 막히는 것은 복구된다. 모르는 값은 읽기도 막는다.
export const CLOSED_BOARD_PERMISSION = BoardPermission.NONE;

export interface User {
  uid: string; // Unique identifier for the user
  realName: string | null;
  nickname: string | null;
  email: string | null;
  profilePhotoURL: string | null;
  bio: string | null;
  phoneNumber: string | null;
  kakaoId: string | null;
  referrer: string | null;
  onboardingComplete: boolean;
  boardPermissions: {
    [boardId: string]: BoardPermission;
  };
  updatedAt: FirebaseTimestamp | null; // 마지막 업데이트 시각 (Firestore Timestamp)
  knownBuddy?: {
    uid: string;
    nickname: string | null;
    profilePhotoURL: string | null;
  };
  profile?: {
    timezone?: string; // IANA timezone identifier (e.g., 'Asia/Seoul')
  };
}

export interface UserRequiredFields {
  uid: string;
  realName: string | null;
  nickname: string | null;
  profilePhotoURL: string | null;
  email: string | null;
  onboardingComplete: boolean;
}

export interface UserOptionalFields {
  bio: string | null;
  phoneNumber: string | null;
  kakaoId: string | null;
  referrer: string | null;
  updatedAt: FirebaseTimestamp | null; // 마지막 업데이트 시각 (Firestore Timestamp)
  knownBuddy?: {
    uid: string;
    nickname: string | null;
    profilePhotoURL: string | null;
  };
  profile?: {
    timezone?: string;
  };
}