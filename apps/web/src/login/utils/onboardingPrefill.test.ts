import { describe, expect, it } from 'vitest';
import type { User } from '@/user/model/User';
import { buildPrefillFormValues } from './onboardingPrefill';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    uid: 'u1',
    realName: null,
    nickname: null,
    email: null,
    profilePhotoURL: null,
    bio: null,
    phoneNumber: null,
    kakaoId: null,
    referrer: null,
    onboardingComplete: false,
    boardPermissions: {},
    updatedAt: null,
    ...overrides,
  };
}

describe('buildPrefillFormValues', () => {
  it('returns defaults with displayName-seeded nickname for first-time users', () => {
    const values = buildPrefillFormValues(null, '카카오닉');
    expect(values).toEqual({
      realName: '',
      nickname: '카카오닉',
      referrer: '',
      newsletter: false,
    });
  });

  it('returns empty defaults when there is no existing user and no displayName', () => {
    expect(buildPrefillFormValues(null, null)).toEqual({
      realName: '',
      nickname: '',
      referrer: '',
      newsletter: false,
    });
  });

  it('hydrates from existing profile and prefers existing nickname over displayName', () => {
    const existing = makeUser({
      realName: '홍길동',
      nickname: '글쓴이',
      phoneNumber: '01012345678',
      kakaoId: null,
      referrer: '추천인',
    });
    const values = buildPrefillFormValues(existing, '구글닉');
    expect(values).toEqual({
      realName: '홍길동',
      nickname: '글쓴이',
      referrer: '추천인',
      newsletter: false,
    });
  });

  it('falls back to displayName when existing nickname is null', () => {
    const values = buildPrefillFormValues(makeUser({ nickname: null }), '구글닉');
    expect(values.nickname).toBe('구글닉');
  });

  it('for a first-time user, leaves every non-nickname field at the default', () => {
    // Regression guard for the late-displayName scenario: if `displayName`
    // arrives after the user has begun typing into other fields, we must NOT
    // overwrite realName/referrer. The one-shot guard in
    // useOnboardingPrefill prevents re-runs, but if that guard is ever lost,
    // this test ensures the prefill values themselves never carry non-default
    // data into other fields for the first-time path.
    const values = buildPrefillFormValues(null, '구글닉');
    expect(values.realName).toBe('');
    expect(values.referrer).toBe('');
  });
});

describe('buildPrefillFormValues 예약된 표시 이름', () => {
  it('신규 가입자의 표시 이름이 매글푸들이면 닉네임을 비워 직접 입력하게 한다', () => {
    expect(buildPrefillFormValues(null, '매글푸들').nickname).toBe('');
  });

  it('기존 사용자에게 닉네임이 없을 때도 예약된 표시 이름을 채우지 않는다', () => {
    expect(buildPrefillFormValues(makeUser(), '매 글 푸 들').nickname).toBe('');
  });

  it('정상 표시 이름은 그대로 채운다', () => {
    expect(buildPrefillFormValues(null, '철수').nickname).toBe('철수');
  });
});
