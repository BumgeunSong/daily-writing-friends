import { ChevronRight, MessagesSquare } from 'lucide-react';
import { useAuth } from '@/shared/hooks/useAuth';
import { ROUTES } from '@/shared/constants/routes';
import { useNavigate } from '@/shared/navigation';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { useKakaoOpenchat } from '@/user/hooks/useKakaoOpenchat';
import { resolveOpenchatMenuRow } from '@/user/utils/openchat';

const ROW_CLASS =
  'reading-hover reading-focus flex h-14 w-full items-center justify-start gap-3 rounded-none border-b border-border/30 px-4 text-base transition-[background-color] duration-200';

/**
 * 설정 메뉴의 "카카오톡 오픈채팅 참여하기" 행.
 * 값이 있으면 페이지로 이동, 비었으면 "준비 중" 비활성 행, 조회에 실패하면 "다시 시도" 행이다.
 */
export function OpenchatMenuRow() {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { data: openchat, isLoading, isError, refetch } = useKakaoOpenchat(Boolean(currentUser));
  const state = resolveOpenchatMenuRow({ isLoading, isError, hasValue: Boolean(openchat) });

  if (state === 'loading') {
    return (
      <div className="flex h-14 w-full items-center gap-3 border-b border-border/30 px-4">
        <div className="size-5 rounded-full bg-muted/60" />
        <div className="h-4 w-36 rounded bg-muted/60" />
      </div>
    );
  }

  return (
    <Button
      variant="ghost"
      disabled={state === 'empty'}
      className={ROW_CLASS}
      onClick={() => (state === 'error' ? void refetch() : navigate(ROUTES.OPENCHAT))}
    >
      <MessagesSquare className="size-5 text-muted-foreground" />
      <span className="text-foreground">카카오톡 오픈채팅 참여하기</span>
      {state === 'ready' ? <ChevronRight className="ml-auto size-5 text-muted-foreground" /> : null}
      {state === 'empty' ? (
        <Badge variant="secondary" className="ml-auto">
          준비 중
        </Badge>
      ) : null}
      {state === 'error' ? (
        <Badge variant="destructive" className="ml-auto">
          불러오지 못함 · 다시 시도
        </Badge>
      ) : null}
    </Button>
  );
}
