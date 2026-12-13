import { ROUTES } from '@/shared/constants/routes';
import type { FirebaseTimestamp } from '@/shared/model/Timestamp';

export function isUserWaitlisted(
  waitingUserIds: readonly string[] | undefined,
  userId: string | undefined,
): boolean {
  if (!userId || !Array.isArray(waitingUserIds)) return false;
  return waitingUserIds.includes(userId);
}

export function resolveJoinDestination(params: {
  isActive: boolean;
  isInWaitingList: boolean;
}): string {
  if (params.isInWaitingList) return ROUTES.JOIN_ALREADY_APPLIED;
  if (params.isActive) return ROUTES.JOIN_FORM_ACTIVE_USER;
  return ROUTES.ONBOARDING;
}

export function nextCohortMenuLabel(cohort: number | undefined): string {
  return cohort ? `${cohort}기 신청하기` : '다음 기수 신청하기';
}

/** 기수 날짜는 한국 시간 기준이라 브라우저 시간대와 무관하게 계산한다. */
const SERVICE_TIME_ZONE = 'Asia/Seoul';

/** `boards.first_day`가 없으면 null이라 칩을 숨긴다. */
export function formatStartDateChip(
  firstDay: Pick<FirebaseTimestamp, 'toDate'> | undefined,
): string | null {
  if (!firstDay) return null;
  const date = firstDay.toDate().toLocaleDateString('ko-KR', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
    timeZone: SERVICE_TIME_ZONE,
  });
  return `${date}에 시작해요`;
}
