import { getDateKey } from '@/shared/utils/dateUtils';

/** 다음 기수 신청 조건: 기수 20개 글쓰기 중 30%. */
export const THIRTY_PERCENT_RULE_POST_COUNT = 6;
export const MAX_RECOGNIZED_POSTS_PER_DAY = 2;

export interface CohortRange {
  firstDay: Date;
  lastDay: Date;
}

export interface ThirtyPercentRuleProgress {
  count: number;
  isMet: boolean;
  remaining: number;
}

/**
 * 기수 범위(양 끝 포함) 안에서 인정되는 글 수를 센다.
 * 주말 글도 세고, 하루(KST)에 인정하는 글은 최대 MAX_RECOGNIZED_POSTS_PER_DAY개다.
 */
export function countRecognizedCohortPosts(createdAts: Date[], range: CohortRange): number {
  const start = range.firstDay.getTime();
  const end = range.lastDay.getTime();
  const perDay = new Map<string, number>();

  for (const createdAt of createdAts) {
    const t = createdAt.getTime();
    if (t < start || t > end) continue;
    const key = getDateKey(createdAt);
    perDay.set(key, (perDay.get(key) ?? 0) + 1);
  }

  let total = 0;
  for (const n of perDay.values()) total += Math.min(n, MAX_RECOGNIZED_POSTS_PER_DAY);
  return total;
}

export function getThirtyPercentRuleProgress(count: number): ThirtyPercentRuleProgress {
  return {
    count,
    isMet: count >= THIRTY_PERCENT_RULE_POST_COUNT,
    remaining: Math.max(0, THIRTY_PERCENT_RULE_POST_COUNT - count),
  };
}

export function describeCohortProgress(count: number): string {
  const { isMet, remaining } = getThirtyPercentRuleProgress(count);
  return isMet ? '다음 기수 신청 조건 충족' : `다음 기수 신청 조건까지 ${remaining}개 남음`;
}

export function cohortProgressNote(count: number): string {
  const { isMet, remaining } = getThirtyPercentRuleProgress(count);
  if (isMet) return '다음 기수 신청 조건을 채웠어요';
  return count === 0
    ? `${remaining}개를 쓰면 다음 기수 신청 조건을 채워요`
    : `${remaining}개만 더 쓰면 다음 기수 신청 조건을 채워요`;
}
