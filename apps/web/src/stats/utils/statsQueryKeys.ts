/**
 * Shared cache-key builders for stats queries.
 *
 * All writers (batch cache seeding, mutations' invalidate, optimistic updates)
 * and readers (usePostProfileBadges, usePostingStreak) MUST use these to
 * prevent silent cache-key drift.
 */
export const badgeQueryKey = (userId: string) => ['postProfileBadges', userId] as const;

export const streakQueryKey = (userId: string) => ['postingStreak', userId] as const;

export const COHORT_POST_COUNT_QUERY_ROOT = ['cohortPostCount'] as const;

export const cohortPostCountQueryKey = (boardId: string, userId: string | undefined) =>
  [...COHORT_POST_COUNT_QUERY_ROOT, boardId, userId] as const;
