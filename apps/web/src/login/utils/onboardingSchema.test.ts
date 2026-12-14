import { describe, expect, it } from 'vitest';
import { ONBOARDING_FORM_DEFAULTS, onboardingSchema } from './onboardingSchema';

const valid = { ...ONBOARDING_FORM_DEFAULTS, realName: '김철수', nickname: '철수' };

function errorFor(overrides: Record<string, string>, field: string) {
  const result = onboardingSchema.safeParse({ ...valid, ...overrides });
  if (result.success) return null;
  return result.error.issues.find((issue) => issue.path[0] === field)?.message ?? null;
}

describe('onboardingSchema 연락처', () => {
  it('전화번호와 카카오톡 ID 없이도 통과한다', () => {
    expect(onboardingSchema.safeParse(valid).success).toBe(true);
  });
});

describe('onboardingSchema 예약된 이름', () => {
  it('필명이 매글푸들(변형 포함)이면 필드 오류를 낸다', () => {
    expect(errorFor({ nickname: '매글푸들' }, 'nickname')).toContain('다른 이름을 입력해 주세요');
    expect(errorFor({ nickname: '매 글 푸 들' }, 'nickname')).toContain('다른 이름을 입력해 주세요');
  });

  it('이름이 매글푸들이면 필드 오류를 낸다', () => {
    expect(errorFor({ realName: '매글\u200b푸들' }, 'realName')).toContain('다른 이름을 입력해 주세요');
  });

  it('비슷하지만 다른 이름은 허용한다', () => {
    expect(errorFor({ nickname: '매글푸들팬' }, 'nickname')).toBeNull();
  });
});
