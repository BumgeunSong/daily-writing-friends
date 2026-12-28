import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { toast } from 'sonner';
import { addUserToBoardWaitingList } from '@/board/utils/boardUtils';
import { UPCOMING_BOARD_QUERY_KEY } from '@/login/hooks/useUpcomingBoard';
import { getSubmitErrorMessage } from '@/login/utils/onboardingDerived';
import type { OnboardingFormSchema } from '@/login/utils/onboardingSchema';
import {
  getSubmitStepOrder,
  resolveOnboardingSubmit,
  type OnboardingSubmitAction,
  type SubmitStepKind,
} from '@/login/utils/onboardingSubmit';
import type { AuthUser } from '@/shared/hooks/useAuth';
import { trackJoinSubmitted } from '@/shared/lib/joinFunnelAnalytics';
import { useNavigate } from '@/shared/navigation';
import { setMyNewsletterSubscription } from '@/user/external/newsletter.api';
import { invalidateNewsletterState } from '@/user/hooks/useNewsletterSubscription';
import { createUserIfNotExists, updateUser } from '@/user/external/user.api';

interface SubmitDeps {
  currentUser: AuthUser | null;
  upcomingBoardId: string | null;
  upcomingCohort: number | null;
  prefillError: string | null;
}

export interface UseOnboardingSubmitResult {
  onSubmit: (values: OnboardingFormSchema) => Promise<void>;
  submitError: string | null;
}

const WAITLIST_FAILED_MESSAGE = '대기자 명단에 추가하는 중 오류가 발생했습니다.';
const NEWSLETTER_FAILED_MESSAGE = '뉴스레터 구독은 설정에서 다시 켤 수 있어요.';
const SESSION_EXPIRED_MESSAGE = '로그인 상태가 만료되었습니다. 다시 로그인해주세요.';

async function joinWaitlist(action: OnboardingSubmitAction): Promise<void> {
  if (action.kind !== 'updateThenWaitlist') return;
  const wasAdded = await addUserToBoardWaitingList(action.boardId, action.uid);
  if (!wasAdded) throw new Error(WAITLIST_FAILED_MESSAGE);
}

async function runSubmitStep(
  step: SubmitStepKind,
  action: OnboardingSubmitAction,
  user: AuthUser,
): Promise<void> {
  switch (step) {
    case 'createUser':
      await createUserIfNotExists(user);
      return;
    case 'writeProfile':
      return updateUser(action.uid, action.profilePayload);
    case 'joinWaitlist':
      return joinWaitlist(action);
    case 'markComplete':
      return updateUser(action.uid, { onboardingComplete: true });
  }
}

/** 신청 자체와 따로 처리한다. 구독이 실패해도 신청은 끝난 상태이므로 막지 않고 알리기만 한다. */
async function subscribeToNewsletter(queryClient: QueryClient, userId: string): Promise<void> {
  try {
    await setMyNewsletterSubscription(true, 'signup_form');
    // 설정 토글이 같은 상태를 읽으므로 캐시를 낡게 두지 않는다.
    await invalidateNewsletterState(queryClient, userId);
  } catch (err) {
    console.error('newsletter subscribe failed', err);
    toast.error(NEWSLETTER_FAILED_MESSAGE);
  }
}

/**
 * Wraps the onboarding submit pipeline. WHAT to write (`resolveOnboardingSubmit`)
 * and the ORDER to write it in (`getSubmitStepOrder`) are pure; this hook owns
 * the side effects and exposes `submitError` so the page renders it inline.
 */
export function useOnboardingSubmit({
  currentUser,
  upcomingBoardId,
  upcomingCohort,
  prefillError,
}: SubmitDeps): UseOnboardingSubmitResult {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const hasTrackedSubmit = useRef(false);

  const runWrites = useCallback(async (action: OnboardingSubmitAction, user: AuthUser) => {
    for (const step of getSubmitStepOrder(action)) {
      await runSubmitStep(step, action, user);
    }
  }, []);

  const onSubmit = useCallback(
    async (values: OnboardingFormSchema) => {
      if (!currentUser?.uid) {
        toast.error(SESSION_EXPIRED_MESSAGE);
        return;
      }
      if (prefillError) {
        setSubmitError(prefillError);
        return;
      }
      setSubmitError(null);

      const action = resolveOnboardingSubmit(values, {
        uid: currentUser.uid,
        upcomingBoardId,
        upcomingCohort,
      });

      try {
        await runWrites(action, currentUser);
        if (values.newsletter) await subscribeToNewsletter(queryClient, currentUser.uid);
        if (action.kind === 'updateThenWaitlist') {
          if (!hasTrackedSubmit.current) {
            hasTrackedSubmit.current = true;
            trackJoinSubmitted({ isMember: false, cohort: action.cohort });
          }
          navigate(action.navigateTo.path, { state: action.navigateTo.state });
          // 이동한 뒤에 무효화한다. 온보딩 화면이 남은 채로 명단이 갱신되면 대기자 가드가 끼어든다.
          void queryClient.invalidateQueries({ queryKey: UPCOMING_BOARD_QUERY_KEY, refetchType: 'all' });
        } else {
          navigate(action.navigateTo.path);
        }
      } catch (err) {
        console.error('useOnboardingSubmit error', err);
        setSubmitError(getSubmitErrorMessage(err));
      }
    },
    [currentUser, prefillError, upcomingBoardId, upcomingCohort, navigate, queryClient, runWrites],
  );

  return { onSubmit, submitError };
}
