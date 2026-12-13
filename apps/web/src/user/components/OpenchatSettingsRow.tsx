import { ChevronDown, ExternalLink, MessagesSquare } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@/shared/hooks/useAuth';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { OpenchatJoinDetails } from '@/user/components/OpenchatJoinDetails';
import { useKakaoOpenchat } from '@/user/hooks/useKakaoOpenchat';

const ROW_CLASS =
  'reading-hover reading-focus flex h-14 w-full items-center justify-start gap-3 rounded-none border-b border-border/30 px-4 text-base transition-[background-color] duration-200';

/** 설정 메뉴의 "카카오톡 오픈채팅 참여하기" 행. 값이 비어 있으면 "준비 중" 뱃지를 단 비활성 행이다. */
export function OpenchatSettingsRow() {
  const { currentUser } = useAuth();
  const { data: openchat, isLoading } = useKakaoOpenchat(Boolean(currentUser));
  const [open, setOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="flex h-14 w-full items-center gap-3 border-b border-border/30 px-4">
        <div className="size-5 rounded-full bg-muted/60" />
        <div className="h-4 w-36 rounded bg-muted/60" />
      </div>
    );
  }

  if (!openchat) {
    return (
      <Button variant="ghost" disabled className={ROW_CLASS}>
        <MessagesSquare className="size-5 text-muted-foreground" />
        <span className="text-foreground">카카오톡 오픈채팅 참여하기</span>
        <Badge variant="secondary" className="ml-auto">
          준비 중
        </Badge>
      </Button>
    );
  }

  return (
    <div className="border-b border-border/30">
      <Button
        variant="ghost"
        className={`${ROW_CLASS} border-b-0`}
        aria-expanded={open}
        aria-controls="openchat-settings-panel"
        onClick={() => setOpen((prev) => !prev)}
      >
        <MessagesSquare className="size-5 text-muted-foreground" />
        <span className="text-foreground">카카오톡 오픈채팅 참여하기</span>
        <ChevronDown
          className={`ml-auto size-5 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </Button>
      {open ? (
        <div id="openchat-settings-panel" className="space-y-3 px-4 pb-4">
          <OpenchatJoinDetails joinCode={openchat.joinCode} />
          <Button asChild variant="default" className="h-11 w-full">
            <a href={openchat.link} target="_blank" rel="noopener noreferrer">
              카카오톡 오픈채팅 열기
              <ExternalLink className="size-4" />
            </a>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
