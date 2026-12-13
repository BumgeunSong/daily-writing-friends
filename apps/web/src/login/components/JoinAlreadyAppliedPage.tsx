import { Check, CalendarDays } from 'lucide-react';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useIsUserInWaitingList } from '@/login/hooks/useIsUserInWaitingList';
import { useUpcomingBoard } from '@/login/hooks/useUpcomingBoard';
import { formatStartDateChip } from '@/login/utils/joinRouting';
import { ROUTES } from '@/shared/constants/routes';
import { Button } from '@/shared/ui/button';

/**
 * 이미 다음 기수를 신청한 사람(active 여부 무관)에게 신청 사실을 알려 주는 페이지.
 */
export default function JoinAlreadyAppliedPage() {
  const navigate = useNavigate();
  const { data: upcomingBoard, isLoading: isBoardLoading } = useUpcomingBoard();
  const { isInWaitingList, isLoading: isCheckingWaitingList } = useIsUserInWaitingList();
  const isLoading = isBoardLoading || isCheckingWaitingList;

  useEffect(() => {
    if (!isLoading && !isInWaitingList) {
      navigate(ROUTES.JOIN_FORM, { replace: true });
    }
  }, [isLoading, isInWaitingList, navigate]);

  if (isLoading || !isInWaitingList) return null;

  const cohortLabel = upcomingBoard?.cohort ? `${upcomingBoard.cohort}기` : '다음 기수';
  const startDateChip = formatStartDateChip(upcomingBoard?.firstDay);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <main className="flex flex-1 flex-col items-center justify-center px-6">
        <div className="max-w-md text-center">
          <div className="mx-auto mb-6 flex size-16 items-center justify-center rounded-full bg-accent/10 text-ring">
            <Check className="size-8" aria-hidden="true" />
          </div>
          <h1 className="mb-4 text-balance text-2xl font-semibold text-foreground lg:text-3xl">
            {cohortLabel}에 이미 신청하셨어요
          </h1>
          <p className="text-pretty leading-relaxed text-muted-foreground lg:text-lg">
            곧 새로운 게시판이 열릴 거예요.
          </p>
          {startDateChip && (
            <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-secondary px-4 py-2 text-sm font-medium text-secondary-foreground">
              <CalendarDays className="size-4" aria-hidden="true" />
              {startDateChip}
            </div>
          )}
        </div>
      </main>

      <div className="border-t border-border p-6">
        <div className="mx-auto max-w-3xl lg:max-w-4xl">
          <Button
            variant="default"
            size="lg"
            className="w-full"
            onClick={() => navigate(ROUTES.BOARDS)}
          >
            게시판으로 돌아가기
          </Button>
        </div>
      </div>
    </div>
  );
}
