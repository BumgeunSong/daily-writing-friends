import { Check, CalendarDays } from 'lucide-react';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useIsUserInWaitingList } from '@/login/hooks/useIsUserInWaitingList';
import { useUpcomingBoard } from '@/login/hooks/useUpcomingBoard';
import { formatStartDateChip } from '@/login/utils/joinRouting';
import { ROUTES } from '@/shared/constants/routes';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

function AlreadyAppliedSkeleton() {
  return (
    <div className="flex min-h-screen flex-col bg-background" aria-busy="true">
      <main className="flex flex-1 flex-col items-center justify-center px-6">
        <div className="flex w-full max-w-md flex-col items-center gap-4">
          <Skeleton className="size-16 rounded-full" />
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-5 w-48" />
        </div>
      </main>
    </div>
  );
}

function AlreadyAppliedError({ onRetry, onGoBoards }: { onRetry: () => void; onGoBoards: () => void }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <main className="flex flex-1 flex-col items-center justify-center px-6">
        <div className="max-w-md text-center">
          <h1 className="mb-4 text-balance text-2xl font-semibold text-foreground lg:text-3xl">
            신청 정보를 불러오지 못했어요
          </h1>
          <p className="text-pretty leading-relaxed text-muted-foreground lg:text-lg">
            잠시 후 다시 시도해 주세요.
          </p>
        </div>
      </main>
      <div className="space-y-3 border-t border-border p-6">
        <div className="mx-auto max-w-3xl space-y-3 lg:max-w-4xl">
          <Button variant="default" size="lg" className="w-full" onClick={onRetry}>
            다시 시도
          </Button>
          <Button variant="outline" size="lg" className="w-full" onClick={onGoBoards}>
            게시판으로 돌아가기
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * 이미 다음 기수를 신청한 사람(active 여부 무관)에게 신청 사실을 알려 주는 페이지.
 * 대기자 조회가 끝나기 전에는 스켈레톤, 실패하면 오류 안내를 보여 준다.
 * 신청 폼으로 보내는 것은 조회가 성공했고 대기자가 아닐 때뿐이다.
 */
export default function JoinAlreadyAppliedPage() {
  const navigate = useNavigate();
  const { data: upcomingBoard } = useUpcomingBoard();
  const { isInWaitingList, isLoading, isError, refetch } = useIsUserInWaitingList();

  const shouldRedirectToForm = !isLoading && !isError && !isInWaitingList;

  useEffect(() => {
    if (shouldRedirectToForm) {
      navigate(ROUTES.JOIN_FORM, { replace: true });
    }
  }, [shouldRedirectToForm, navigate]);

  if (isError) {
    return (
      <AlreadyAppliedError
        onRetry={() => void refetch()}
        onGoBoards={() => navigate(ROUTES.BOARDS)}
      />
    );
  }

  if (isLoading || shouldRedirectToForm) return <AlreadyAppliedSkeleton />;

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
