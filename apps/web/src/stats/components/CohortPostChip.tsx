import { getThirtyPercentRuleProgress } from '@/stats/utils/cohortPostCount';

interface CohortPostChipProps {
  count: number;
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

/** 달성 여부를 색뿐 아니라 모양(체크 원/빈 원)과 글자(개수)로도 알린다. */
export function CohortPostChip({ count }: CohortPostChipProps) {
  const { isMet } = getThirtyPercentRuleProgress(count);

  return (
    <span
      role='img'
      aria-label={`이번 기수 ${count}개 작성, ${describeCohortProgress(count)}`}
      className={`inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-full py-0.5 pl-1.5 pr-2.5 text-xs font-semibold tabular-nums text-foreground ${
        isMet ? 'bg-success/15' : 'bg-secondary'
      }`}
    >
      <svg viewBox='0 0 24 24' className='size-4 shrink-0' aria-hidden='true'>
        {isMet ? (
          <>
            <circle cx='12' cy='12' r='10' className='fill-success' />
            <path
              d='m8 12.5 2.8 2.8L16.5 9.5'
              fill='none'
              strokeWidth='2.4'
              strokeLinecap='round'
              strokeLinejoin='round'
              className='stroke-success-foreground'
            />
          </>
        ) : (
          <circle cx='12' cy='12' r='9' fill='none' strokeWidth='2' className='stroke-muted-foreground' />
        )}
      </svg>
      이번 기수 {count}개
    </span>
  );
}
