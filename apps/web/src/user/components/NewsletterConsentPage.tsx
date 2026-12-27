import { NO_ACTION_ERROR_MESSAGE } from '@/shared/constants/errorMessages';
import { ROUTES } from '@/shared/constants/routes';
import { useNoIndexMeta } from '@/shared/hooks/useNoIndexMeta';
import { useNavigate, useSearchParams } from '@/shared/navigation';
import { Skeleton } from '@/shared/ui/skeleton';
import { NewsletterLinkCard } from '@/user/components/NewsletterLinkCard';
import { useNewsletterLink } from '@/user/hooks/useNewsletterLink';

const UNSUBSCRIBE_HINT = '메일 아래 ‘수신 거부’ 링크로 언제든 그만 받을 수 있어요.';

/** 메일의 "소식 메일 받기" 링크가 여는 공개 페이지. 버튼을 눌러야 동의가 기록된다. */
export default function NewsletterConsentPage() {
  useNoIndexMeta();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { view, isSubmitting, hasActionError, submit, reload } = useNewsletterLink(searchParams.get('token'), 'consent');

  const goApp = { label: '매글프 앱으로 가기', variant: 'outline' as const, onClick: () => navigate('/') };

  switch (view) {
    case 'loading':
      return (
        <div className="flex min-h-screen items-center justify-center px-4" aria-busy="true">
          <Skeleton className="h-80 w-full max-w-md rounded-lg" />
        </div>
      );
    case 'confirm':
      return (
        <NewsletterLinkCard
          badge="avatar"
          title="소식 메일을 받아 보시겠어요?"
          description="매글프 소식과 재미있는 글을 메일로 보내 드려요. 아래 버튼을 누르면 동의가 기록돼요."
          errorLine={hasActionError ? NO_ACTION_ERROR_MESSAGE : undefined}
          actions={[
            { label: '소식 메일 받기', variant: 'cta', busy: isSubmitting, onClick: () => void submit('consent') },
          ]}
          fine={UNSUBSCRIBE_HINT}
        />
      );
    case 'done':
      return (
        <NewsletterLinkCard
          badge="success"
          title="이제 소식 메일을 보내 드릴게요"
          description="동의해 주셔서 고마워요. 그만 받고 싶을 땐 메일 맨 아래 ‘수신 거부’ 링크를 누르면 바로 처리돼요."
          actions={[goApp]}
        />
      );
    case 'already':
      return (
        <NewsletterLinkCard
          badge="avatar"
          title="이미 소식 메일을 받고 계세요"
          description="따로 할 일은 없어요. 그만 받고 싶다면 메일 아래 ‘수신 거부’ 링크나 앱 설정에서 바꿀 수 있어요."
          actions={[goApp]}
        />
      );
    case 'blocked':
      return (
        <NewsletterLinkCard
          badge="blocked"
          title="이 주소로는 메일을 보낼 수 없어요"
          description="메일이 닿지 않아 보내기를 멈춘 주소예요. 도움이 필요하면 앱의 피드백으로 알려 주세요."
          actions={[goApp]}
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
          description="링크가 만료되었거나 올바르지 않아요. 매글프 앱에 로그인해서 설정에서 직접 구독할 수 있어요."
          actions={[
            { label: '설정으로 가기', variant: 'outline', onClick: () => navigate(ROUTES.USER_SETTINGS) },
          ]}
        />
      );
  }
}
