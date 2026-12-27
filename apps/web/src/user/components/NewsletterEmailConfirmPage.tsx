import { NO_ACTION_ERROR_MESSAGE } from '@/shared/constants/errorMessages';
import { ROUTES } from '@/shared/constants/routes';
import { useNoIndexMeta } from '@/shared/hooks/useNoIndexMeta';
import { useNavigate, useSearchParams } from '@/shared/navigation';
import { Skeleton } from '@/shared/ui/skeleton';
import { NewsletterLinkCard } from '@/user/components/NewsletterLinkCard';
import { useNewsletterLink } from '@/user/hooks/useNewsletterLink';
import { confirmButtonLabel } from '@/user/utils/newsletterEmail';

/** 확인 메일의 링크가 여는 공개 페이지. 버튼을 눌러야 주소가 바뀌고, 구독이 꺼져 있었다면 함께 켜진다. */
export default function NewsletterEmailConfirmPage() {
  useNoIndexMeta();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { view, status, email, isSubmitting, hasActionError, submit, reload } = useNewsletterLink(
    searchParams.get('token'),
    'email_change',
  );

  const goApp = { label: '매글프 앱으로 가기', variant: 'outline' as const, onClick: () => navigate('/') };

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
          badge="mail"
          title="이 주소로 뉴스레터를 받을까요?"
          description={email ?? ''}
          errorLine={hasActionError ? NO_ACTION_ERROR_MESSAGE : undefined}
          actions={[
            {
              label: confirmButtonLabel(status),
              variant: 'cta',
              busy: isSubmitting,
              onClick: () => void submit('confirm_email'),
            },
          ]}
        />
      );
    case 'done':
      return (
        <NewsletterLinkCard
          badge="success"
          title="받을 이메일을 바꿨어요"
          description={`이제 ${email ?? '이 주소'}로 뉴스레터를 보내 드릴게요.`}
          actions={[goApp]}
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
          description="링크가 만료되었거나 이미 사용했어요. 다른 주소로 다시 요청했거나 취소한 경우에도 이전 링크는 쓸 수 없어요. 앱 설정에서 다시 요청해 주세요."
          actions={[
            { label: '설정으로 가기', variant: 'outline', onClick: () => navigate(ROUTES.NEWSLETTER_EMAIL) },
          ]}
        />
      );
  }
}
