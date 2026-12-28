import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef } from 'react';
import { useForm, type FieldValues, type UseFormRegister } from 'react-hook-form';
import { useNavigate } from '@/shared/navigation';
import { useIsUserInWaitingList } from '@/login/hooks/useIsUserInWaitingList';
import { useOnboardingPrefill } from '@/login/hooks/useOnboardingPrefill';
import { useOnboardingSubmit } from '@/login/hooks/useOnboardingSubmit';
import { useUpcomingBoard } from '@/login/hooks/useUpcomingBoard';
import { ROUTES } from '@/shared/constants/routes';
import { getOnboardingHeader } from '@/login/utils/onboardingDerived';
import {
  ONBOARDING_FORM_DEFAULTS,
  onboardingSchema,
  type OnboardingFormSchema,
} from '@/login/utils/onboardingSchema';
import { useAuth } from '@/shared/hooks/useAuth';
import { trackJoinFormViewed } from '@/shared/lib/joinFunnelAnalytics';
import { useNewsletterState } from '@/user/hooks/useNewsletterSubscription';
import { shouldShowNewsletterCheckbox } from '@/user/utils/newsletter';
import { Card, CardContent } from '@/shared/ui/card';
import CohortSummaryCard from './CohortSummaryCard';
import FormHeader from './JoinFormHeader';
import OnboardingFormFields from './OnboardingFormFields';
import OnboardingLoadingSkeleton from './OnboardingLoadingSkeleton';
import OnboardingSubmitBar from './OnboardingSubmitBar';

/**
 * Loading sequence (waterfall acknowledged in design.md D3):
 *   Stage 1: useAuth() resolves uid
 *   Stage 2: in parallel — useUpcomingBoard, useIsUserInWaitingList, fetchUser(uid)
 * The single skeleton covers both stages so callers see one loading surface, not two.
 */
export default function OnboardingPage() {
  const navigate = useNavigate();
  const { currentUser, loading: authLoading } = useAuth();
  const { data: upcomingBoard, isLoading: isBoardLoading } = useUpcomingBoard();
  const { isInWaitingList, isLoading: isWaitingLoading } = useIsUserInWaitingList();
  const { data: newsletterState, isLoading: isNewsletterLoading } = useNewsletterState(currentUser?.uid);

  const form = useForm<OnboardingFormSchema>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: ONBOARDING_FORM_DEFAULTS,
  });
  const { register: typedRegister, handleSubmit, formState } = form;
  // FormField is typed against FieldValues; widen the typed register to interop.
  const register = typedRegister as unknown as UseFormRegister<FieldValues>;

  const { isPrefilling, prefillError } = useOnboardingPrefill(
    { uid: currentUser?.uid, displayName: currentUser?.displayName, authLoading },
    form,
  );

  useEffect(() => {
    if (!isWaitingLoading && isInWaitingList) {
      navigate(ROUTES.BOARDS, { replace: true });
    }
  }, [isInWaitingList, isWaitingLoading, navigate]);

  const isLoading = authLoading || isBoardLoading || isWaitingLoading || isPrefilling || isNewsletterLoading;
  const showNewsletter = newsletterState ? shouldShowNewsletterCheckbox(newsletterState) : false;
  const hasCohort = Boolean(upcomingBoard?.cohort);

  const hasTrackedFormViewed = useRef(false);
  const isFormVisible = !isLoading && !isInWaitingList && Boolean(currentUser);

  useEffect(() => {
    if (!isFormVisible || hasTrackedFormViewed.current) return;
    hasTrackedFormViewed.current = true;
    trackJoinFormViewed({ isMember: false, cohort: upcomingBoard?.cohort });
  }, [isFormVisible, upcomingBoard?.cohort]);

  const { onSubmit, submitError } = useOnboardingSubmit({
    currentUser,
    upcomingBoardId: upcomingBoard?.id ?? null,
    upcomingCohort: upcomingBoard?.cohort ?? null,
    prefillError,
  });

  if (isLoading) return <OnboardingLoadingSkeleton />;

  const { title: headerTitle, subtitle: headerSubtitle } = getOnboardingHeader(upcomingBoard);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 lg:max-w-4xl">
        <FormHeader title={headerTitle} subtitle={headerSubtitle} />

        {upcomingBoard?.cohort ? (
          <div className="mb-4">
            <CohortSummaryCard upcomingBoard={upcomingBoard} />
          </div>
        ) : null}

        <Card className="reading-shadow border-0 bg-card">
          <CardContent className="p-6">
            <form id="onboarding-form" onSubmit={handleSubmit(onSubmit)} className="space-y-6">
              <OnboardingFormFields
                register={register}
                errors={formState.errors}
                submitError={submitError}
                showNewsletter={showNewsletter}
              />
            </form>
          </CardContent>
        </Card>
      </div>

      <OnboardingSubmitBar
        isSubmitting={formState.isSubmitting}
        hasPrefillError={prefillError !== null}
        hasCohort={hasCohort}
      />

    </div>
  );
}
