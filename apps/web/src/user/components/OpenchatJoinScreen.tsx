import { ExternalLink } from 'lucide-react';
import { ROUTES } from '@/shared/constants/routes';
import { useAuth } from '@/shared/hooks/useAuth';
import { useNavigate } from '@/shared/navigation';
import { Button } from '@/shared/ui/button';
import { OpenchatJoinDetails } from '@/user/components/OpenchatJoinDetails';
import type { OpenchatInfo } from '@/user/utils/openchat';

interface OpenchatJoinScreenProps {
  heading: string;
  /** 링크와 참여코드. 비어 있으면 null. */
  openchat: OpenchatInfo | null | undefined;
  /** 값이 비었을 때 제목 아래에 보여 줄 안내. 없으면 아무것도 보이지 않는다. */
  emptyNote?: string;
  /** 조회에 실패했을 때 보여 줄 안내. 값이 비어 있는 것과 구분해 다시 시도 버튼과 함께 보인다. */
  errorNote?: string;
  onRetry?: () => void;
}

/**
 * 가입 완료 화면과 설정의 오픈채팅 페이지가 같이 쓰는 전체 화면.
 * 값이 있으면 안내·참여코드·내 닉네임과 하단 CTA(오픈채팅 이동 primary, 게시판 가기 secondary)를,
 * 없으면 하단에 게시판 가기 하나만 둔다.
 */
export function OpenchatJoinScreen({ heading, openchat, emptyNote, errorNote, onRetry }: OpenchatJoinScreenProps) {
  const navigate = useNavigate();
  const { currentUser } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <main className="flex flex-1 flex-col items-center justify-center px-6">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-4 text-center">
            <h1 className="text-2xl font-semibold text-foreground lg:text-3xl">{heading}</h1>
            {openchat ? (
              <p className="text-pretty break-keep leading-relaxed text-muted-foreground lg:text-lg">
                카카오톡 오픈채팅방에 오시면 기수 시작할 때 알려드려요
              </p>
            ) : errorNote ? (
              <>
                <p role="alert" className="text-pretty break-keep leading-relaxed text-destructive lg:text-lg">
                  {errorNote}
                </p>
                {onRetry ? (
                  <Button variant="outline" className="h-11" onClick={onRetry}>
                    다시 시도
                  </Button>
                ) : null}
              </>
            ) : emptyNote ? (
              <p className="text-pretty break-keep leading-relaxed text-muted-foreground lg:text-lg">{emptyNote}</p>
            ) : null}
          </div>
          {openchat ? <OpenchatJoinDetails joinCode={openchat.joinCode} /> : null}
        </div>
      </main>

      <div className="border-t border-border p-6">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 lg:max-w-4xl">
          {openchat ? (
            <Button asChild variant="default" className="h-11 w-full" size="lg">
              <a href={openchat.link} target="_blank" rel="noopener noreferrer">
                카카오톡 오픈채팅방 이동하기
                <ExternalLink className="size-4" aria-hidden="true" />
                <span className="sr-only">(새 창에서 열림)</span>
              </a>
            </Button>
          ) : null}
          <Button
            variant={openchat ? 'outline' : 'default'}
            onClick={() => navigate(currentUser ? ROUTES.BOARDS : '/')}
            className="h-11 w-full"
            size="lg"
          >
            {currentUser ? '게시판 가기' : '홈으로'}
          </Button>
        </div>
      </div>
    </div>
  );
}
