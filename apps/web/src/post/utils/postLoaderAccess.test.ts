import { describe, it, expect } from 'vitest';
import {
  BoardAccessDenial,
  buildAccessDenialResponse,
  checkBoardAccess,
  isUnknownLoaderError,
  mapPostLoaderError,
  resolveAccessDenial,
} from './postLoaderAccess';
import { PostVisibility } from '@/post/model/Post';
import { SupabaseNetworkError } from '@/shared/external/supabaseClient';
import { BoardPermission, type User } from '@/user/model/User';

const makeUser = (
  boardPermissions: Record<string, BoardPermission> = {},
): User =>
  ({
    uid: 'u1',
    realName: null,
    nickname: null,
    email: null,
    profilePhotoURL: null,
    bio: null,
    phoneNumber: null,
    kakaoId: null,
    referrer: null,
    onboardingComplete: true,
    boardPermissions,
    updatedAt: null,
  }) as User;

describe('checkBoardAccess', () => {
  describe('when userData is missing', () => {
    it('denies as user-not-found', () => {
      expect(checkBoardAccess(null, 'b1')).toBe(BoardAccessDenial.USER_NOT_FOUND);
    });
  });

  describe('when userData has no permission for the board', () => {
    it('denies with no-permission for empty permissions', () => {
      expect(checkBoardAccess(makeUser({}), 'b1')).toBe(BoardAccessDenial.NO_PERMISSION);
    });

    it('denies with no-permission for a different board only', () => {
      expect(checkBoardAccess(makeUser({ otherBoard: BoardPermission.READ }), 'b1')).toBe(BoardAccessDenial.NO_PERMISSION);
    });
  });

  describe('when userData has read or write permission', () => {
    it('allows read', () => {
      expect(checkBoardAccess(makeUser({ b1: BoardPermission.READ }), 'b1')).toBeNull();
    });

    it('allows write', () => {
      expect(checkBoardAccess(makeUser({ b1: BoardPermission.WRITE }), 'b1')).toBeNull();
    });
  });

  describe('when permission is NONE (the closed value for unknown stored permissions)', () => {
    it('denies with no-permission so an unknown stored value cannot grant read', () => {
      expect(checkBoardAccess(makeUser({ b1: BoardPermission.NONE }), 'b1')).toBe(
        BoardAccessDenial.NO_PERMISSION,
      );
    });
  });

  describe('when permission string is unknown', () => {
    it('denies with no-permission (regression guard against typo-permissions like admin)', () => {
      const user = makeUser({ b1: 'admin' as unknown as BoardPermission });
      expect(checkBoardAccess(user, 'b1')).toBe(BoardAccessDenial.NO_PERMISSION);
    });
  });
});

describe('buildAccessDenialResponse', () => {
  it('returns 403 for user-not-found', async () => {
    const response = buildAccessDenialResponse(BoardAccessDenial.USER_NOT_FOUND);
    expect(response.status).toBe(403);
    expect(await response.text()).toBe('User data not found');
  });

  it('returns 403 for no-permission', async () => {
    const response = buildAccessDenialResponse(BoardAccessDenial.NO_PERMISSION);
    expect(response.status).toBe(403);
    expect(await response.text()).toBe('Access denied - insufficient board permissions');
  });
});

describe('mapPostLoaderError', () => {
  describe('when the error is already a Response', () => {
    it('returns the same Response unchanged (preserves permission/auth status codes)', () => {
      const original = new Response('Forbidden', { status: 403 });
      expect(mapPostLoaderError(original)).toBe(original);
    });
  });

  describe('when the error is a SupabaseNetworkError', () => {
    it('returns a 503 response', () => {
      const error = new SupabaseNetworkError({
        message: 'network down',
        details: '',
        hint: '',
        code: '',
      } as never);
      const response = mapPostLoaderError(error);
      expect(response.status).toBe(503);
    });
  });

  describe('when the error is anything else', () => {
    it('returns 404 for a generic Error', () => {
      expect(mapPostLoaderError(new Error('boom')).status).toBe(404);
    });

    it('returns 404 for a non-Error value (string)', () => {
      expect(mapPostLoaderError('unexpected').status).toBe(404);
    });

    it('returns 404 for undefined', () => {
      expect(mapPostLoaderError(undefined).status).toBe(404);
    });
  });
});

describe('isUnknownLoaderError', () => {
  it('returns false for a Response (already shaped — not unknown)', () => {
    expect(isUnknownLoaderError(new Response('x', { status: 403 }))).toBe(false);
  });

  it('returns false for SupabaseNetworkError (classified as network)', () => {
    const error = new SupabaseNetworkError({
      message: 'network down',
      details: '',
      hint: '',
      code: '',
    } as never);
    expect(isUnknownLoaderError(error)).toBe(false);
  });

  it('returns true for a generic Error (must reach Sentry, not silently 404)', () => {
    expect(isUnknownLoaderError(new TypeError('Cannot read properties of undefined'))).toBe(true);
  });

  it('returns true for non-Error values (e.g. a thrown string or undefined)', () => {
    expect(isUnknownLoaderError('boom')).toBe(true);
    expect(isUnknownLoaderError(undefined)).toBe(true);
  });
});

describe('resolveAccessDenial', () => {
  it('lets a member through when the board check passed', () => {
    expect(resolveAccessDenial(null, null)).toBeNull();
  });

  it('lets a user without board permission read a members post', () => {
    expect(resolveAccessDenial(BoardAccessDenial.NO_PERMISSION, { visibility: PostVisibility.MEMBERS })).toBeNull();
  });

  it.each([PostVisibility.BOARD, PostVisibility.PRIVATE])(
    'keeps the permission error for a %s post',
    (visibility) => {
      expect(resolveAccessDenial(BoardAccessDenial.NO_PERMISSION, { visibility })).toBe(BoardAccessDenial.NO_PERMISSION);
    },
  );

  it('keeps the permission error when the post could not be read', () => {
    expect(resolveAccessDenial(BoardAccessDenial.NO_PERMISSION, null)).toBe(BoardAccessDenial.NO_PERMISSION);
  });

  it('never lets a missing user through', () => {
    expect(resolveAccessDenial(BoardAccessDenial.USER_NOT_FOUND, { visibility: PostVisibility.MEMBERS })).toBe(BoardAccessDenial.USER_NOT_FOUND);
  });
});
