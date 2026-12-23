import { withoutReservedName } from '@/post/utils/noticeRules';
import type { User } from '@/user/model/User';
import { ONBOARDING_FORM_DEFAULTS, type OnboardingFormSchema } from './onboardingSchema';

/**
 * Pure derivation of initial form values for the onboarding form.
 * Handles both the returning-user path (seed from `existing`) and the
 * first-time path (seed nickname from auth `displayName` if available).
 * Returning `null` realName/nickname/etc. coerce to empty strings so
 * react-hook-form receives a consistent shape.
 */
export function buildPrefillFormValues(
  existing: User | null,
  displayName: string | null | undefined,
): OnboardingFormSchema {
  if (existing) {
    return {
      realName: existing.realName ?? '',
      nickname: existing.nickname ?? withoutReservedName(displayName) ?? '',
      referrer: existing.referrer ?? '',
      newsletter: ONBOARDING_FORM_DEFAULTS.newsletter,
    };
  }
  return {
    ...ONBOARDING_FORM_DEFAULTS,
    nickname: withoutReservedName(displayName) ?? '',
  };
}
