import { describe, it, expect, vi, beforeEach } from 'vitest';
import type * as SupabaseClientModule from '@/shared/external/supabaseClient';
import type { AuthUser } from '@/shared/hooks/useAuth';

const mockUsersInsert = vi.fn();
const mockUsersUpsert = vi.fn();
const mockPermissionsUpsert = vi.fn();
const mockGetSupabaseClient = vi.fn();
const mockFetchUserFromSupabase = vi.fn();
let mockTablesAccessed: string[] = [];

vi.mock('@/shared/external/supabaseClient', async () => {
  const actual = await vi.importActual<typeof SupabaseClientModule>(
    '@/shared/external/supabaseClient',
  );
  return {
    ...actual,
    getSupabaseClient: () => mockGetSupabaseClient(),
  };
});

vi.mock('./user.reads', () => ({
  fetchUserFromSupabase: (...args: unknown[]) => mockFetchUserFromSupabase(...args),
  fetchAllUsersFromSupabase: vi.fn(),
  fetchUsersWithBoardPermissionFromSupabase: vi.fn(),
}));

vi.mock('@/sentry', () => ({
  addSentryBreadcrumb: vi.fn(),
}));

vi.mock('@/shared/lib/queryErrorTracking', () => ({
  trackQueryError: vi.fn(),
  trackMutationError: vi.fn(),
  trackQuerySuccess: vi.fn(),
}));

import { queryClient } from '@/shared/lib/queryClient';
import { userQueryKey } from '@/user/utils/userQueryKeys';
import { createUserIfNotExists, createUserIfNotExistsViaCache, fetchUser } from './user.api';

const authUser: AuthUser = {
  uid: 'test-uid',
  email: 'test@example.com',
  displayName: 'Test User',
  photoURL: null,
};

describe('createUserIfNotExists', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTablesAccessed = [];
    mockGetSupabaseClient.mockReturnValue({
      from: (table: string) => {
        mockTablesAccessed.push(table);
        if (table === 'users') {
          return { insert: mockUsersInsert, upsert: mockUsersUpsert };
        }
        if (table === 'user_board_permissions') {
          return { upsert: mockPermissionsUpsert };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    });
    // Default: success.
    mockUsersInsert.mockResolvedValue({ error: null });
    mockUsersUpsert.mockResolvedValue({ error: null });
    mockPermissionsUpsert.mockResolvedValue({ error: null });
  });

  it('skips insert when user already exists', async () => {
    mockFetchUserFromSupabase.mockResolvedValue({ uid: 'test-uid' });

    expect(await createUserIfNotExists(authUser)).toBe(false);

    expect(mockUsersInsert).not.toHaveBeenCalled();
    expect(mockUsersUpsert).not.toHaveBeenCalled();
    expect(mockPermissionsUpsert).not.toHaveBeenCalled();
  });

  it('writes the users row with idempotent upsert (onConflict: id, ignoreDuplicates: true)', async () => {
    mockFetchUserFromSupabase.mockResolvedValue(null);

    await createUserIfNotExists(authUser);

    expect(mockUsersUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'test-uid', email: 'test@example.com' }),
      expect.objectContaining({ onConflict: 'id', ignoreDuplicates: true }),
    );
    expect(mockUsersInsert).not.toHaveBeenCalled();
  });

  it('표시 이름이 매글푸들이면 닉네임과 실명을 비워 INSERT가 사칭 방지 트리거에 걸리지 않게 한다', async () => {
    mockFetchUserFromSupabase.mockResolvedValue(null);

    await createUserIfNotExists({ ...authUser, displayName: '매 글 푸 들' });

    expect(mockUsersUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'test-uid', nickname: null, real_name: null }),
      expect.anything(),
    );
  });

  it('가입 시 user_board_permissions 에는 아무것도 쓰지 않는다', async () => {
    mockFetchUserFromSupabase.mockResolvedValue(null);

    await createUserIfNotExists(authUser);

    expect(mockPermissionsUpsert).not.toHaveBeenCalled();
    expect(mockTablesAccessed).toEqual(['users']);
  });

  it('does not throw when a concurrent caller has already inserted the row (TOCTOU race)', async () => {
    // Simulates the production race from Sentry issue 7460374739:
    //   - fetchUser sees no row (race partner has not committed yet)
    //   - by the time we write, a concurrent createUserIfNotExists has finished
    //
    // The current code calls `upsert(..., { onConflict: 'id', ignoreDuplicates: true })`
    // which translates to a server-side `Prefer: resolution=ignore-duplicates` and is
    // semantically `INSERT ... ON CONFLICT DO NOTHING` — so the conflict simply
    // returns an empty result with `error: null`. We mock that exact shape (no error,
    // no data) and assert: (a) no throw, (b) upsert was called with the
    // race-safe options. If anyone later swaps upsert back to `.insert(...)`,
    // the assertion on the upsert call shape will fail before runtime regression
    // hits prod.
    mockFetchUserFromSupabase.mockResolvedValue(null);
    mockUsersUpsert.mockResolvedValue({ data: null, error: null });

    await expect(createUserIfNotExists(authUser)).resolves.toBe(true);
    expect(mockUsersUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'test-uid' }),
      expect.objectContaining({ onConflict: 'id', ignoreDuplicates: true }),
    );
    expect(mockUsersInsert).not.toHaveBeenCalled();
  });
});

describe('createUserIfNotExists 존재 확인 조회', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSupabaseClient.mockReturnValue({
      from: () => ({ upsert: mockUsersUpsert }),
    });
    mockUsersUpsert.mockResolvedValue({ error: null });
  });

  it('주입한 조회 함수로 존재를 확인하고 직접 users를 읽지 않는다', async () => {
    const lookup = vi.fn().mockResolvedValue({ uid: authUser.uid });

    expect(await createUserIfNotExists(authUser, lookup)).toBe(false);

    expect(lookup).toHaveBeenCalledWith(authUser.uid);
    expect(mockFetchUserFromSupabase).not.toHaveBeenCalled();
  });

  it('주입한 조회가 null이면 새 행을 만든다', async () => {
    const lookup = vi.fn().mockResolvedValue(null);

    expect(await createUserIfNotExists(authUser, lookup)).toBe(true);

    expect(mockUsersUpsert).toHaveBeenCalledTimes(1);
  });
});

describe('createUserIfNotExistsViaCache', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();
    mockGetSupabaseClient.mockReturnValue({
      from: () => ({ upsert: mockUsersUpsert }),
    });
    mockUsersUpsert.mockResolvedValue({ error: null });
  });

  it('같은 유저를 동시에 조회하는 로더와 users 요청 하나를 나눠 쓴다', async () => {
    mockFetchUserFromSupabase.mockResolvedValue({ uid: authUser.uid });

    await Promise.all([
      createUserIfNotExistsViaCache(authUser),
      queryClient.ensureQueryData({
        queryKey: userQueryKey(authUser.uid),
        queryFn: () => fetchUser(authUser.uid),
      }),
    ]);

    expect(mockFetchUserFromSupabase).toHaveBeenCalledTimes(1);
  });

  it('이미 캐시된 유저가 있으면 users를 다시 읽지 않는다', async () => {
    queryClient.setQueryData(userQueryKey(authUser.uid), { uid: authUser.uid });

    expect(await createUserIfNotExistsViaCache(authUser)).toBe(false);

    expect(mockFetchUserFromSupabase).not.toHaveBeenCalled();
  });

  it('조회가 실패하면 재시도 없이 한 번만 읽고 그대로 던진다', async () => {
    mockFetchUserFromSupabase.mockRejectedValue(new Error('network'));

    await expect(createUserIfNotExistsViaCache(authUser)).rejects.toThrow('network');

    expect(mockFetchUserFromSupabase).toHaveBeenCalledTimes(1);
  });

  it('새 행을 만들면 캐시된 null이 남지 않아 다음 조회가 새로 읽는다', async () => {
    mockFetchUserFromSupabase.mockResolvedValueOnce(null);

    expect(await createUserIfNotExistsViaCache(authUser)).toBe(true);

    mockFetchUserFromSupabase.mockResolvedValueOnce({ uid: authUser.uid });
    const loaded = await queryClient.fetchQuery({
      queryKey: userQueryKey(authUser.uid),
      queryFn: () => fetchUser(authUser.uid),
    });
    expect(loaded).toEqual({ uid: authUser.uid });
  });
});
