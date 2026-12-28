import { Skeleton } from '@/shared/ui/skeleton';

/**
 * 인증과 라우팅 판정이 끝나기 전에 보이는 앱 셸.
 * index.html의 `#app-shell`과 상단 바 높이, 글자 크기, 테두리를 맞춰 교체될 때 어긋나지 않게 한다.
 */
export function AppShellSkeleton() {
  return (
    <div role="status" aria-label="불러오는 중" className="min-h-screen bg-background text-foreground">
      <header className="flex h-14 items-center border-b border-border px-4 text-lg font-semibold">
        매일 글쓰기 프렌즈
      </header>
      <div className="space-y-4 p-4">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </div>
    </div>
  );
}
