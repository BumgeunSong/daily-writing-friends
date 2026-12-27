import { NO_ACTION_ERROR_MESSAGE } from '@/shared/constants/errorMessages';
import { ROUTES } from '@/shared/constants/routes';
import { useNoIndexMeta } from '@/shared/hooks/useNoIndexMeta';
import { useNavigate, useSearchParams } from '@/shared/navigation';
import { Skeleton } from '@/shared/ui/skeleton';
import { NewsletterLinkCard } from '@/user/components/NewsletterLinkCard';
import { useNewsletterLink } from '@/user/hooks/useNewsletterLink';

/** 메일 본문의 "수신 거부" 링크가 여는 공개 페이지. 버튼 한 번으로 끝나고, 다시 구독할 수 있다. */
export default function NewsletterUnsubscribePage() {
  useNoIndexMeta();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { view, isSubmitting, hasActionError, submit, reload } = useNewsletterLink(searchParams.get('token'), 'unsubscribe');

  const goApp = { label: '매글프 앱으로 가기', variant: 'ghost' as const, onClick: () => navigate('/') };
  const resubscribe = {
    label: '다시 구독하기',
    variant: 'outline' as const,
    busy: isSubmitting,
    onClick: () => void submit('resubscribe'),
  };
  const retryLine = hasActionError ? NO_ACTION_ERROR_MESSAGE : undefined;

  switch (view) {
    case 'loading':
      return (
        <div className="flex min-h-screen items-center justify-center px-4" aria-busy="true">
          <Skeleton className="h-72 w-full max-w-md rounded-lg" />
        </div>
      );
    case 'confirm':
      return (
        <NewsletterLinkCard
          badge="avatar"
          title="소식 메일 수신을 거부할까요?"
          description="‘수신 거부하기’를 누르면 더 이상 소식 메일을 보내지 않아요."
          errorLine={retryLine}
          actions={[
            { label: '수신 거부하기', variant: 'default', busy: isSubmitting, onClick: () => void submit('unsubscribe') },
          ]}
        />
      );
    case 'done':
      return (
        <NewsletterLinkCard
          badge="success"
          title="수신을 거부했어요"
          description="이제 소식 메일을 보내지 않아요. 잘못 눌렀다면 다시 구독할 수 있어요."
          errorLine={retryLine}
          actions={[resubscribe, goApp]}
        />
      );
    case 'already':
      return (
        <NewsletterLinkCard
          badge="mail"
          title="이미 수신을 거부한 상태예요"
          description="소식 메일을 보내지 않고 있어요. 다시 받고 싶다면 아래 버튼을 눌러 주세요."
          errorLine={retryLine}
          actions={[resubscribe, goApp]}
        />
      );
    case 'resubscribed':
      return (
        <NewsletterLinkCard
          badge="success"
          title="다시 구독했어요"
          description="소식 메일을 다시 보내 드릴게요. 그만 받고 싶을 땐 메일 아래 ‘수신 거부’를 눌러 주세요."
          actions={[{ ...goApp, variant: 'outline' }]}
        />
      );
    case 'blocked':
      return (
        <NewsletterLinkCard
          badge="blocked"
          title="이 주소로는 메일을 보낼 수 없어요"
          description="메일이 닿지 않아 보내기를 멈춘 주소예요. 도움이 필요하면 앱의 피드백으로 알려 주세요."
          actions={[{ ...goApp, variant: 'outline' }]}
        />
      );
    case 'no_email':
      return (
        <NewsletterLinkCard
          badge="mail"
          title="받을 이메일이 등록되어 있지 않아요"
          description="계정에 이메일이 없어서 처리할 수 없어요. 매글프 앱 설정에서 이메일을 등록해 주세요."
          actions={[
            { label: '설정으로 가기', variant: 'outline', onClick: () => navigate(ROUTES.USER_SETTINGS) },
          ]}
        />
      );
    case 'retry':
      return (
        <NewsletterLinkCard
          badge="mail"
          title="링크를 확인하지 못했어요"
          description={NO_ACTION_ERROR_MESSAGE}
          actions={[{ label: '다시 시도', variant: 'outline', onClick: reload }]}
        />
      );
    default:
      return (
        <NewsletterLinkCard
          badge="mail"
          title="링크를 열 수 없어요"
          description="링크가 올바르지 않아요. 매글프 앱에 로그인해서 설정에서 직접 수신을 거부할 수 있어요."
          actions={[
            { label: '설정으로 가기', variant: 'outline', onClick: () => navigate(ROUTES.USER_SETTINGS) },
          ]}
        />
      );
  }
}
