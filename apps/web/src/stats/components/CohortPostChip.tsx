import {
  type CohortChipState,
  cohortProgressNote,
  describeCohortProgress,
  getThirtyPercentRuleProgress,
} from '@/stats/utils/cohortPostCount';

interface CohortPostChipProps {
  count: number;
}

/** 달성 여부를 색뿐 아니라 모양(체크 원/빈 원)과 글자(개수)로도 알린다. */
export function CohortPostChip({ count }: CohortPostChipProps) {
  const { isMet } = getThirtyPercentRuleProgress(count);

  return (
    <span
      role='img'
      aria-label={`이번 기수 ${count}개 작성, ${describeCohortProgress(count)}`}
      className={`inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-full py-0.5 pl-1.5 pr-2.5 text-xs font-semibold tabular-nums text-foreground ${
        isMet ? 'bg-[hsl(var(--success)/0.15)]' : 'bg-secondary'
      }`}
    >
      <svg viewBox='0 0 24 24' className='size-4 shrink-0' aria-hidden='true'>
        {isMet ? (
          <>
            <circle cx='12' cy='12' r='10' className='fill-[hsl(var(--success))]' />
            <path
              d='m8 12.5 2.8 2.8L16.5 9.5'
              fill='none'
              strokeWidth='2.4'
              strokeLinecap='round'
              strokeLinejoin='round'
              className='stroke-[hsl(var(--success-foreground))]'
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

const NOTE_CLASS = 'mx-3 border-t border-border/50 py-3 text-sm text-muted-foreground md:mx-4';

/** 칩 자리. 로딩 중에는 칩 높이(h-5)만 잡아 늦게 나타나도 카드가 밀리지 않게 한다. */
export function CohortChipSlot({ state }: { state: CohortChipState }) {
  if (state.status === 'loading') return <span aria-hidden='true' className='block h-5' />;
  if (state.status === 'ready') return <CohortPostChip count={state.count} />;
  return null;
}

/** 설명 줄 자리. 로딩 중에는 같은 모양의 보이지 않는 줄로 높이를 잡는다. */
export function CohortNoteSlot({ state }: { state: CohortChipState }) {
  if (state.status === 'loading') {
    return (
      <p aria-hidden='true' className={`${NOTE_CLASS} invisible`}>
        &nbsp;
      </p>
    );
  }
  if (state.status === 'ready') return <p className={NOTE_CLASS}>{cohortProgressNote(state.count)}</p>;
  return null;
}
