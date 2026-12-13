import { ChevronRight, Heart, KeyRound, LogOut, MessagesSquare, Trash2, SquareArrowRight, Moon, Sun } from 'lucide-react';
import { useMemo } from 'react';
import { useNavigate } from '@/shared/navigation';
import { toast } from 'sonner';
import { ROUTES } from '@/shared/constants/routes';
import { signOutUser } from '@/shared/auth/supabaseAuth';
import { SentryFeedbackDialog } from '@/shared/components/SentryFeedbackDialog';
import { useAuth } from '@/shared/hooks/useAuth';
import { useClearCache } from '@/shared/hooks/useClearCache';
import { useTheme } from '@/shared/hooks/useTheme';
import { useHasPasswordIdentity } from '@/user/hooks/useHasPasswordIdentity';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/shared/ui/alert-dialog';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { useKakaoOpenchat } from '@/user/hooks/useKakaoOpenchat';
import { Switch } from '@/shared/ui/switch';

const FAIRY_DONATE_URL = 'https://fairy.hada.io/@daily-writing-friends';

function buildDonateUrl(userId: string | undefined): string {
  if (!userId) return FAIRY_DONATE_URL;
  const payload = encodeURIComponent(JSON.stringify({ dwf_user_id: userId }));
  return `${FAIRY_DONATE_URL}?payload=${payload}`;
}

export default function UserSettingPage() {
  const navigate = useNavigate();
  const clearCache = useClearCache();
  const { theme, toggleTheme } = useTheme();
  const { currentUser } = useAuth();
  const donateUrl = useMemo(() => buildDonateUrl(currentUser?.uid), [currentUser?.uid]);
  const hasPassword = useHasPasswordIdentity();
  const { data: openchat, isLoading: isOpenchatLoading } = useKakaoOpenchat(Boolean(currentUser));

  // 로그아웃
  const handleSignOut = async () => {
    try {
      await signOutUser();
      navigate('/login');
    } catch (error) {
      toast.error('로그아웃에 실패했습니다. 다시 시도해주세요.', {position: 'bottom-center'});
    }
  };


  // 캐시 삭제
  const handleClearCache = async () => {
    const result = await clearCache({
      clearReactQuery: true,
      clearBrowserCache: true,
      clearLocalStorage: true,
    });
    if (result.success) {
      toast.success('캐시가 성공적으로 삭제되었습니다.', {position: 'bottom-center'});
    } else {
      toast.error('캐시 삭제에 실패했습니다. 다시 시도해주세요.', {position: 'bottom-center'});
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-background py-3">
        <div className="container mx-auto flex items-center justify-between px-3 md:px-4">
          <div className="flex min-h-[44px] items-center space-x-2 rounded-lg p-2">
            <span className="text-xl font-semibold tracking-tight text-foreground md:text-2xl">설정</span>
          </div>
        </div>
      </header>
      <main className="container mx-auto px-3 py-2 md:px-4">
        <div className="reading-shadow space-y-0 overflow-hidden rounded-lg border border-border/50 bg-card">
          <div className="flex h-14 w-full items-center justify-between border-b border-border/30 px-4">
            <div className="flex items-center gap-3">
              {theme === 'dark' ? (
                <Moon className="size-5 text-muted-foreground" />
              ) : (
                <Sun className="size-5 text-muted-foreground" />
              )}
              <span className="text-base text-foreground">다크 모드</span>
            </div>
            <Switch
              checked={theme === 'dark'}
              onCheckedChange={toggleTheme}
              aria-label="다크 모드 토글"
            />
          </div>
          {hasPassword === null ? (
            <div className="flex h-14 w-full items-center gap-3 border-b border-border/30 px-4">
              <div className="size-5 rounded-full bg-muted/60" />
              <div className="h-4 w-24 rounded bg-muted/60" />
            </div>
          ) : hasPassword ? (
            <Button
              variant="ghost"
              className="reading-hover reading-focus flex h-14 w-full items-center justify-start gap-3 rounded-none border-b border-border/30 px-4 text-base transition-[background-color] duration-200"
              onClick={() => navigate(ROUTES.CHANGE_PASSWORD)}
            >
              <KeyRound className="size-5 text-muted-foreground" />
              <span className="text-foreground">비밀번호 변경</span>
              <span className="ml-auto text-xs text-muted-foreground">설정됨</span>
            </Button>
          ) : (
            <Button
              variant="ghost"
              className="reading-hover reading-focus flex h-14 w-full items-center justify-start gap-3 rounded-none border-b border-border/30 px-4 text-base transition-[background-color] duration-200"
              onClick={() => navigate(ROUTES.ADD_LOGIN_METHOD)}
            >
              <KeyRound className="size-5 text-muted-foreground" />
              <span className="text-foreground">로그인 수단 추가</span>
            </Button>
          )}
          <Button
            variant="ghost"
            className="reading-hover reading-focus flex h-14 w-full items-center justify-start gap-3 rounded-none border-b border-border/30 px-4 text-base transition-[background-color] duration-200"
            onClick={handleSignOut}
          >
            <LogOut className="size-5 text-muted-foreground" />
            <span className="text-foreground">로그아웃</span>
          </Button>
          <SentryFeedbackDialog />
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="destructive"
                className="reading-hover reading-focus flex h-14 w-full items-center justify-start gap-3 rounded-none border-b border-border/30 px-4 text-base transition-[background-color] duration-200"
              >
                <Trash2 className="size-5" /> 
                <span>캐시 삭제</span>
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>캐시를 삭제하시겠습니까?</AlertDialogTitle>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>취소</AlertDialogCancel>
                <AlertDialogAction onClick={handleClearCache} className="bg-destructive hover:bg-destructive/90">
                  삭제
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <Button
            variant="ghost"
            className="reading-hover reading-focus flex h-14 w-full items-center justify-start gap-3 rounded-none border-b border-border/30 px-4 text-base transition-[background-color] duration-200"
            onClick={() => navigate('/join/form')}
          >
            <SquareArrowRight className="size-5 text-ring" />
            <span className="text-ring">다음 기수 신청하기</span>
          </Button>
          {isOpenchatLoading ? (
            <div className="flex h-14 w-full items-center gap-3 border-b border-border/30 px-4">
              <div className="size-5 rounded-full bg-muted/60" />
              <div className="h-4 w-36 rounded bg-muted/60" />
            </div>
          ) : (
            <Button
              variant="ghost"
              disabled={!openchat}
              className="reading-hover reading-focus flex h-14 w-full items-center justify-start gap-3 rounded-none border-b border-border/30 px-4 text-base transition-[background-color] duration-200"
              onClick={() => navigate(ROUTES.OPENCHAT)}
            >
              <MessagesSquare className="size-5 text-muted-foreground" />
              <span className="text-foreground">카카오톡 오픈채팅 참여하기</span>
              {openchat ? (
                <ChevronRight className="ml-auto size-5 text-muted-foreground" />
              ) : (
                <Badge variant="secondary" className="ml-auto">
                  준비 중
                </Badge>
              )}
            </Button>
          )}
          <Button
            asChild
            variant="ghost"
            className="reading-hover reading-focus flex h-auto w-full items-center justify-start gap-3 whitespace-normal rounded-none border-b border-border/30 px-4 py-3 text-base transition-[background-color] duration-200"
          >
            <a
              href={donateUrl}
              target="_blank"
              rel="external noopener noreferrer"
            >
              <Heart className="size-5 shrink-0 text-muted-foreground" />
              <div className="flex min-w-0 flex-col items-start gap-0.5">
                <span className="text-foreground">후원하기</span>
                <span className="text-pretty text-left text-xs font-normal leading-snug text-muted-foreground">
                  작은 후원으로 매글프라는 공간이 오래갈 수 있도록 도와주세요.
                </span>
              </div>
            </a>
          </Button>
        </div>
      </main>
    </div>
  );
}
