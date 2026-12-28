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

import { createUserIfNotExists } from './user.api';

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
