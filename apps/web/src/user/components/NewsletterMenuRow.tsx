import { AlertTriangle, ChevronRight, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { NO_ACTION_ERROR_MESSAGE } from '@/shared/constants/errorMessages';
import { ROUTES } from '@/shared/constants/routes';
import { useAuth } from '@/shared/hooks/useAuth';
import { useNavigate } from '@/shared/navigation';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Switch } from '@/shared/ui/switch';
import { useNewsletterState, useSetNewsletterSubscription } from '@/user/hooks/useNewsletterSubscription';
import { resolveNewsletterRow } from '@/user/utils/newsletter';

const ROW_CLASS = 'flex min-h-14 w-full items-center gap-3 border-b border-border/30 px-4';
const LABEL = '매글프 뉴스레터 구독하기';

/**
 * 설정 메뉴의 "매글프 뉴스레터 구독하기" 행. 설명 없이 아이콘, 제목, 컨트롤만 둔다.
 * 보낼 수 있는 주소가 있으면 스위치, 없거나 막혔으면 해결 버튼이다.
 */
export function NewsletterMenuRow() {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const userId = currentUser?.uid;
  const { data, isLoading, isError, refetch } = useNewsletterState(userId);
  const { mutate, isLoading: isSaving } = useSetNewsletterSubscription(userId);

  const state = resolveNewsletterRow({
    isLoading,
    isError,
    hasEmail: data?.hasEmail ?? false,
    status: data?.status ?? 'none',
  });

  if (state === 'loading') {
    return (
      <div className={ROW_CLASS}>
        <div className="size-5 rounded-full bg-muted/60" />
        <div className="h-4 w-36 rounded bg-muted/60" />
      </div>
    );
  }

  const toggle = (subscribed: boolean) =>
    mutate(
      { subscribed, source: 'settings' },
      {
        onSuccess: (result) => {
          if (result === 'no_email') {
            toast.error('받을 이메일이 없어요. 이메일을 먼저 등록해 주세요', { position: 'bottom-center' });
            return;
          }
          if (result === 'blocked') return;
          toast.success(subscribed ? '이제 뉴스레터를 보내 드릴게요' : '수신을 거부했어요', { position: 'bottom-center' });
        },
        onError: () => toast.error(NO_ACTION_ERROR_MESSAGE, { position: 'bottom-center' }),
      },
    );

  return (
    <div className={ROW_CLASS}>
      <Mail className="size-5 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-col items-start gap-1 py-2">
        <span className="break-keep text-base text-foreground">{LABEL}</span>
        {state === 'check-email' ? (
          <AlertTriangle className="size-4 text-orange-500" role="img" aria-label="이메일 확인 필요" />
        ) : null}
        {state === 'error' ? (
          <p role="alert" className="break-keep text-[13px] leading-relaxed text-muted-foreground">
            {NO_ACTION_ERROR_MESSAGE}
          </p>
        ) : null}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {state === 'register-email' ? (
          <Button variant="outline" className="h-9" onClick={() => navigate(ROUTES.NEWSLETTER_EMAIL)}>
            이메일 등록하기
          </Button>
        ) : null}
        {state === 'check-email' ? (
          <Button variant="outline" className="h-9" onClick={() => navigate(ROUTES.NEWSLETTER_EMAIL)}>
            이메일 변경
          </Button>
        ) : null}
        {state === 'error' ? (
          <Badge variant="destructive" className="cursor-pointer" onClick={() => void refetch()}>
            다시 시도
          </Badge>
        ) : null}
        {state === 'switch-on' || state === 'switch-off' ? (
          <>
            <Switch
              checked={state === 'switch-on'}
              disabled={isSaving}
              onCheckedChange={toggle}
              aria-label={LABEL}
            />
            <Button
              variant="ghost"
              size="icon"
              className="size-11 text-muted-foreground"
              aria-label="받을 이메일 변경"
              onClick={() => navigate(ROUTES.NEWSLETTER_EMAIL)}
            >
              <ChevronRight className="size-5" />
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}
