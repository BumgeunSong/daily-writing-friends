import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/shared/hooks/useAuth';
import { Button } from '@/shared/ui/button';
import { useUserNickname } from '@/user/hooks/useUserNickname';

interface OpenchatJoinDetailsProps {
  joinCode: string;
}

/** 참여코드(복사 가능), 내 닉네임, 닉네임 안내 문구. 링크 이동 버튼은 화면마다 따로 둔다. */
export function OpenchatJoinDetails({ joinCode }: OpenchatJoinDetailsProps) {
  const { currentUser } = useAuth();
  const { nickname } = useUserNickname(currentUser?.uid ?? null);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(joinCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('복사하지 못했어요. 참여코드를 직접 선택해 복사해 주세요.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="divide-y divide-border/60 rounded-lg bg-muted/60">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">참여코드</p>
            <p className="select-all break-all text-lg font-semibold tracking-wide text-foreground">
              {joinCode}
            </p>
          </div>
          <Button type="button" variant="outline" onClick={handleCopy} className="h-11 shrink-0 gap-1.5 px-4">
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copied ? '복사됨' : '복사'}
          </Button>
        </div>
        {nickname ? (
          <div className="px-4 py-3">
            <p className="text-xs text-muted-foreground">내 닉네임</p>
            <p className="text-base font-semibold text-foreground">{nickname}</p>
          </div>
        ) : null}
      </div>
      <p className="text-pretty break-keep text-sm leading-relaxed text-muted-foreground">
        카카오톡 오픈채팅 닉네임을 내 매글프 닉네임으로 정해 주세요.
      </p>
    </div>
  );
}
