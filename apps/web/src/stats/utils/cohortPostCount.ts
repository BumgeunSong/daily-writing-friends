import { getDateKey } from '@/shared/utils/dateUtils';

/** 다음 기수 신청 조건: 기수 20개 글쓰기 중 30%. */
export const THIRTY_PERCENT_RULE_POST_COUNT = 6;
export const MAX_RECOGNIZED_POSTS_PER_DAY = 2;

export const MS_PER_SECOND = 1000;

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
 * `boards.last_day`는 밀리초 없이 저장돼(예: 23:59:59) 그 초 안에 쓴 글이 `> last_day`로 빠질 수 있다.
 * 끝 경계를 그 초가 끝나는 직전(.999)까지 포함한다.
 */
export function endOfSecond(date: Date): number {
  return Math.floor(date.getTime() / MS_PER_SECOND) * MS_PER_SECOND + (MS_PER_SECOND - 1);
}

/**
 * 기수 범위(양 끝 포함) 안에서 인정되는 글 수를 센다.
 * 주말 글도 세고, 하루(KST)에 인정하는 글은 최대 MAX_RECOGNIZED_POSTS_PER_DAY개다.
 * 비공개 글도 센다. 쓴 글의 양이 규칙의 기준이고 공개 여부는 상관없다고 owner가 정했다.
 */
export function countRecognizedCohortPosts(createdAts: Date[], range: CohortRange): number {
  const start = range.firstDay.getTime();
  const end = endOfSecond(range.lastDay);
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

/**
 * 내 카드 칩의 표시 상태.
 * - loading: 자리만 잡아 둔다(늦게 나타나도 카드 높이가 변하지 않게)
 * - none: 기수 기간이 없다
 * - error: 조회 실패
 * none과 error는 둘 다 칩을 숨기지만 구분해 둔다.
 */
export type CohortChipState =
  | { status: 'loading' }
  | { status: 'ready'; count: number }
  | { status: 'none' }
  | { status: 'error' };

export function toCohortChipState(query: {
  data: number | null | undefined;
  isError: boolean;
}): CohortChipState {
  if (query.isError) return { status: 'error' };
  if (query.data === undefined) return { status: 'loading' };
  if (query.data === null) return { status: 'none' };
  return { status: 'ready', count: query.data };
}
