// This file is for the ALL API that related to 'User' domain model.
// Use a consistent naming convention; fetchX() → read-only function, createX(), updateX() → write, cacheX() → caching helpers (if used outside)
// Abstract repetitive Firebase logic into helpers

import { withoutReservedName } from '@/post/utils/noticeRules';
import { uploadImage } from '@/shared/external/imageStorage';
import { getSupabaseClient, throwOnError } from '@/shared/external/supabaseClient';
import { fetchUserFromSupabase, fetchAllUsersFromSupabase, fetchUsersWithBoardPermissionFromSupabase } from './user.reads';
import type { User, UserOptionalFields, UserRequiredFields } from '@/user/model/User';
import type { AuthUser } from '@/shared/auth/authTypes';
import { queryClient } from '@/shared/lib/queryClient';
import { mapUserToSupabaseUpdate } from '@/user/utils/userMappers';
import { userQueryKey } from '@/user/utils/userQueryKeys';
import { resizeImageBlob } from '@/shared/utils/resizeImageBlob';
import { AVATAR_CACHE_CONTROL_SECONDS } from '@/shared/utils/storageConstants';

// Supabase에서 User 데이터 읽기
export async function fetchUser(uid: string): Promise<User | null> {
    return fetchUserFromSupabase(uid);
}

// Supabase에 User 데이터 생성
// 동시성 안전: createUserIfNotExists 가 두 곳(useAuth + JoinForm)에서 동시에 호출될 수 있어
// users_pkey 충돌이 나는 TOCTOU 레이스를 방지하기 위해
// supabase-js 의 upsert(..., { onConflict: 'id', ignoreDuplicates: true }) 로 idempotent 하게 작성한다.
// 내부적으로 PostgREST 의 Prefer: resolution=ignore-duplicates 를 사용하므로 의미상
// INSERT ... ON CONFLICT DO NOTHING 과 동일하지만, 실제 호출은 upsert API 임을 분명히 한다.
export async function createUser(data: Omit<User, 'boardPermissions'>): Promise<void> {
    const supabase = getSupabaseClient();
    throwOnError(await supabase.from('users').upsert({
        id: data.uid,
        real_name: data.realName || null,
        nickname: data.nickname || null,
        email: data.email || null,
        profile_photo_url: data.profilePhotoURL || null,
        bio: data.bio || null,
        phone_number: data.phoneNumber || null,
        kakao_id: data.kakaoId || null,
        referrer: data.referrer || null,
        onboarding_complete: data.onboardingComplete ?? false,
    }, { onConflict: 'id', ignoreDuplicates: true }));
}

// Supabase의 User 데이터 수정
export async function updateUser(uid: string, data: Partial<User>): Promise<void> {
    const supabase = getSupabaseClient();
    const updateData = mapUserToSupabaseUpdate(data);
    if (Object.keys(updateData).length > 0) {
        throwOnError(await supabase.from('users').update(updateData).eq('id', uid));
    }
}

// Supabase의 User 데이터 삭제
export async function deleteUser(uid: string): Promise<void> {
    const supabase = getSupabaseClient();
    throwOnError(await supabase.from('users').delete().eq('id', uid));
}

// 특정 boardIds에 write 권한이 있는 모든 사용자 데이터 가져오기
export async function fetchUsersWithBoardPermission(boardIds: string[]): Promise<User[]> {
    if (boardIds.length === 0) return [];
    return fetchUsersWithBoardPermissionFromSupabase(boardIds);
}

// 프로필 사진 업로드 및 URL 반환
// 클라이언트에서 256x256 JPEG로 리사이즈 후 업로드. Cache-Control 메타데이터 부여.
// 버킷은 덮어쓰기를 막은 append-only 라 재업로드마다 새 경로({uid}/{timestamp}.jpg)를 쓰고, 경로 자체가 버전 키 역할을 한다.
export async function uploadUserProfilePhoto(userId: string, file: File): Promise<string> {
    const blob = await resizeImageBlob(file, {
        width: 256,
        height: 256,
        quality: 0.85,
        mimeType: 'image/jpeg',
    });
    return uploadImage({
        bucket: 'profile-photos',
        path: `${userId}/${Date.now()}.jpg`,
        file: blob,
        contentType: 'image/jpeg',
        cacheControl: AVATAR_CACHE_CONTROL_SECONDS,
    });
}


/**
 * Supabase에 User가 없으면 생성하는 함수입니다.
 * 이미 존재하는 경우 아무 작업도 수행하지 않습니다.
 * 이 함수는 Auth에서 로그인된 유저가 Users 테이블에도 존재해야 할 때 사용됩니다.
 * @param lookup 존재 확인에 쓰는 조회 함수. 쿼리 캐시를 거치는 함수를 넘기면 같은 시점의 다른 조회와 요청 하나를 공유한다.
 * @returns 새 행을 만들었으면 true, 이미 있어 건드리지 않았으면 false
 */
export async function createUserIfNotExists(
    user: AuthUser,
    lookup: (uid: string) => Promise<User | null> = fetchUser,
): Promise<boolean> {
    const existing = await lookup(user.uid);
    if (existing) return false;

    const requiredFields: UserRequiredFields = {
        uid: user.uid,
        // 표시 이름이 예약어(매글푸들)면 비워 두고 온보딩에서 직접 입력받는다.
        // 그대로 INSERT하면 사칭 방지 트리거가 가입 자체를 거부한다.
        realName: withoutReservedName(user.displayName),
        nickname: withoutReservedName(user.displayName),
        email: user.email,
        profilePhotoURL: user.photoURL,
        onboardingComplete: false,
    }

    const defaultUserFields: UserOptionalFields = {
        bio: null,
        phoneNumber: null,
        kakaoId: null,
        referrer: null,
        updatedAt: null,
    }
    await createUser({
        ...requiredFields,
        ...defaultUserFields,
    });
    return true;
}

/**
 * 로그인 직후 AuthProvider가 호출한다. 같은 시점에 라우트 로더도 같은 유저를 조회하므로
 * 쿼리 캐시를 거쳐 users + user_board_permissions 요청을 하나로 합친다.
 * 새 행을 만들면 캐시에 남은 null을 무효화한다.
 */
export async function createUserIfNotExistsViaCache(user: AuthUser): Promise<boolean> {
    const created = await createUserIfNotExists(user, (uid) =>
        queryClient.fetchQuery({ queryKey: userQueryKey(uid), queryFn: () => fetchUser(uid), retry: false }),
    );
    if (created) await queryClient.invalidateQueries(userQueryKey(user.uid));
    return created;
}

/**
 * 모든 유저를 반환합니다 (관리자/검색용)
 * @returns User[]
 */
export async function fetchAllUsers(): Promise<User[]> {
    return fetchAllUsersFromSupabase();
}

/** 차단 */
export async function blockUser(blockerId: string, blockedId: string) {
  const supabase = getSupabaseClient();
  throwOnError(await supabase.from('blocks').insert({
    blocker_id: blockerId,
    blocked_id: blockedId,
  }));
}

/** 차단 해제 */
export async function unblockUser(blockerId: string, blockedId: string) {
  const supabase = getSupabaseClient();
  throwOnError(await supabase.from('blocks').delete().match({
    blocker_id: blockerId,
    blocked_id: blockedId,
  }));
}

/** 내가 차단한 유저 목록 */
export async function getBlockedUsers(userId: string): Promise<string[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('blocks')
    .select('blocked_id')
    .eq('blocker_id', userId);
  if (error) throw error;
  return (data || []).map(row => row.blocked_id);
}

/** 나를 차단한 유저 목록 */
export async function getBlockedByUsers(userId: string): Promise<string[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('blocks')
    .select('blocker_id')
    .eq('blocked_id', userId);
  if (error) throw error;
  // Canonical (sorted) order: this list is hashed positionally into React Query
  // keys, so a reordered result would otherwise force a spurious refetch.
  return (data || []).map(row => row.blocker_id).sort();
}
