import { z } from 'zod';
import { RESERVED_NAME_MESSAGE, isMaegeulPoodleName } from '@/post/utils/noticeRules';

export const onboardingSchema = z
  .object({
    realName: z
      .string()
      .trim()
      .min(2, '이름은 2글자 이상이어야 합니다.')
      .refine((v) => !isMaegeulPoodleName(v), RESERVED_NAME_MESSAGE),
    nickname: z
      .string()
      .trim()
      .min(1, '필명을 입력해주세요.')
      .refine((v) => !isMaegeulPoodleName(v), RESERVED_NAME_MESSAGE),
    referrer: z.string(),
    newsletter: z.boolean(),
  });

export type OnboardingFormSchema = z.infer<typeof onboardingSchema>;

export const ONBOARDING_FORM_DEFAULTS: OnboardingFormSchema = {
  realName: '',
  nickname: '',
  referrer: '',
  newsletter: false,
};
