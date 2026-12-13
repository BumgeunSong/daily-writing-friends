import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import type { OnboardingFormSchema } from '@/login/utils/onboardingSchema';
import FormField from '@/shared/components/FormField';

interface OnboardingFormFieldsProps {
  register: UseFormRegister<any>;
  errors: FieldErrors<OnboardingFormSchema>;
  submitError: string | null;
}

/** All visible form rows + inline error rows for the onboarding form. */
export default function OnboardingFormFields({
  register,
  errors,
  submitError,
}: OnboardingFormFieldsProps) {
  return (
    <>
      <FormField
        id="realName"
        label="이름"
        type="text"
        inputMode="text"
        placeholder="이름을 입력해주세요"
        register={register}
        error={errors.realName}
      />
      <FormField
        id="nickname"
        label="필명"
        type="text"
        inputMode="text"
        placeholder="매글프에서 사용할 이름"
        register={register}
        error={errors.nickname}
        hint="카카오톡 오픈채팅 닉네임으로도 써요."
      />
      <FormField
        id="referrer"
        label="추천인"
        type="text"
        inputMode="text"
        placeholder="매글프를 소개해준 지인 이름 (선택)"
        register={register}
        error={errors.referrer}
        optional
      />
      {submitError && <p className="text-sm text-destructive">{submitError}</p>}
    </>
  );
}
