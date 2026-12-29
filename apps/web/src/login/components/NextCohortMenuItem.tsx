import { SquareArrowRight } from 'lucide-react';
import { useIsUserInWaitingList } from '@/login/hooks/useIsUserInWaitingList';
import { useUpcomingBoard } from '@/login/hooks/useUpcomingBoard';
import { nextCohortMenuLabel } from '@/login/utils/joinRouting';
import { ROUTES } from '@/shared/constants/routes';
import { JOIN_CTA_SOURCES, trackJoinCtaClicked } from '@/shared/lib/joinFunnelAnalytics';
import { useNavigate } from '@/shared/navigation';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';

/** 설정 메뉴의 "N기 신청하기" 행. 이미 신청했으면 뱃지를 붙이고 강조색을 뺀다. */
export function NextCohortMenuItem() {
  const navigate = useNavigate();
  const { data: upcomingBoard } = useUpcomingBoard();
  const { isInWaitingList } = useIsUserInWaitingList();

  const handleClick = () => {
    trackJoinCtaClicked({
      cta: JOIN_CTA_SOURCES.SETTINGS_NEXT_COHORT,
      isLoggedIn: true,
      isMember: true,
      cohort: upcomingBoard?.cohort,
    });
    navigate(ROUTES.JOIN_FORM);
  };

  return (
    <Button
      variant="ghost"
      className="reading-hover reading-focus flex h-14 w-full items-center justify-start gap-3 rounded-none border-b border-border/30 px-4 text-base transition-[background-color] duration-200"
      onClick={handleClick}
    >
      <SquareArrowRight
        className={isInWaitingList ? 'size-5 text-muted-foreground' : 'size-5 text-ring'}
      />
      <span className={isInWaitingList ? undefined : 'text-ring'}>
        {nextCohortMenuLabel(upcomingBoard?.cohort)}
      </span>
      {isInWaitingList && (
        <Badge variant="secondary" className="ml-auto">
          이미 신청함
        </Badge>
      )}
    </Button>
  );
}
