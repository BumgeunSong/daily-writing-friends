import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import type { OnboardingFormSchema } from '@/login/utils/onboardingSchema';
import FormField from '@/shared/components/FormField';
import { Checkbox } from '@/shared/ui/checkbox';

interface OnboardingFormFieldsProps {
  register: UseFormRegister<any>;
  errors: FieldErrors<OnboardingFormSchema>;
  submitError: string | null;
  /** 이미 구독 중이거나 이메일이 없는 계정에는 보이지 않는다. */
  showNewsletter: boolean;
}

/** All visible form rows + inline error rows for the onboarding form. */
export default function OnboardingFormFields({
  register,
  errors,
  submitError,
  showNewsletter,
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
      {showNewsletter && (
        <label htmlFor="newsletter" className="flex min-h-11 cursor-pointer items-start gap-3">
          <Checkbox id="newsletter" {...register('newsletter')} />
          <span className="block">
            <span className="block text-sm font-medium leading-6">
              매글프 뉴스레터 구독하기 <span className="font-normal text-muted-foreground">(선택)</span>
            </span>
            <span className="mt-0.5 block break-keep text-xs leading-normal text-muted-foreground">
              소식과 재미있는 글을 메일로 보내 드려요. 언제든 그만 받을 수 있어요.
            </span>
          </span>
        </label>
      )}
      {submitError && <p className="text-sm text-destructive">{submitError}</p>}
    </>
  );
}
