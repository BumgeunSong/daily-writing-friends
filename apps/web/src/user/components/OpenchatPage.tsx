import { useAuth } from '@/shared/hooks/useAuth';
import { Skeleton } from '@/shared/ui/skeleton';
import { OpenchatJoinScreen } from '@/user/components/OpenchatJoinScreen';
import { useKakaoOpenchat } from '@/user/hooks/useKakaoOpenchat';

function OpenchatPageSkeleton() {
  return (
    <div className="flex min-h-screen flex-col bg-background" aria-busy="true">
      <main className="flex flex-1 flex-col items-center justify-center px-6">
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center gap-4">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-5 w-64" />
          </div>
          <Skeleton className="h-32 w-full rounded-lg" />
        </div>
      </main>
      <div className="border-t border-border p-6">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 lg:max-w-4xl">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      </div>
    </div>
  );
}

export default function OpenchatPage() {
  const { currentUser } = useAuth();
  const { data: openchat, isLoading, isError, refetch } = useKakaoOpenchat(Boolean(currentUser));

  if (isLoading) return <OpenchatPageSkeleton />;

  return (
    <OpenchatJoinScreen
      heading="카카오톡 오픈채팅"
      openchat={openchat}
      emptyNote="준비 중이에요. 열리면 여기서 알려드릴게요."
      errorNote={isError ? '안내를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.' : undefined}
      onRetry={() => void refetch()}
    />
  );
}
