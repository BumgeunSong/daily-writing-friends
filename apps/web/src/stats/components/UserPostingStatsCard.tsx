import ComposedAvatar from '@/shared/ui/ComposedAvatar';
import { Card, CardContent } from '@/shared/ui/card';
import type { WritingStats } from '@/stats/model/WritingStats';
import { cohortProgressNote } from '@/stats/utils/cohortPostCount';
import { CohortPostChip } from './CohortPostChip';
import { ContributionGraph } from './ContributionGraph';
import { WritingBadgeComponent } from './WritingBadgeComponent';

interface UserPostingStatsCardProps {
  stats: WritingStats;
  onClick?: () => void;
  isCurrentUser?: boolean;
  /** 이번 기수에 인정되는 내 글 수. 내 카드에서만 칩으로 보인다. */
  cohortPostCount?: number | null;
}

export function UserPostingStatsCard({ stats, onClick, isCurrentUser = false, cohortPostCount }: UserPostingStatsCardProps) {
  const { user, contributions } = stats;
  const cohortCount = isCurrentUser && typeof cohortPostCount === 'number' ? cohortPostCount : undefined;

  return (
    <Card className='w-full rounded-xl border border-border/50 bg-card shadow-sm'>
      <CardContent
        className='reading-hover reading-focus flex cursor-pointer items-start gap-4 px-3 py-4 transition-[transform,background-color] duration-200 active:scale-[0.99] md:px-4'
        onClick={onClick}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
      >
        <div className='flex flex-1 items-start gap-4'>
          <ComposedAvatar
            className='shrink-0'
            size={48}
            src={user.profilePhotoURL || undefined}
            alt={user.nickname || 'User'}
            fallback={user.nickname?.[0] || user.realname?.[0] || 'U'}
            loading={isCurrentUser ? 'eager' : 'lazy'}
          />
          <div className='flex min-w-0 flex-col gap-1.5'>
            <h3 className='truncate text-base font-semibold text-card-foreground md:text-lg'>
              {user.nickname || user.realname || 'Anonymous'}
            </h3>
            <div className='flex flex-wrap gap-1'>
              {stats.badges.map((badge) => (
                <WritingBadgeComponent key={badge.name} badge={badge} />
              ))}
            </div>
            {cohortCount !== undefined && <CohortPostChip count={cohortCount} />}
          </div>
        </div>
        <div className='flex shrink-0 flex-col items-end gap-2'>
          <ContributionGraph type='posting' contributions={contributions} className='w-24' />
        </div>
      </CardContent>
      {cohortCount !== undefined && (
        <p className='mx-3 border-t border-border/50 py-3 text-sm text-muted-foreground md:mx-4'>
          {cohortProgressNote(cohortCount)}
        </p>
      )}
    </Card>
  );
}
