import { ROUTES } from '@/shared/constants/routes';
import { useNavigate } from '@/shared/navigation';
import { Button } from '@/shared/ui/button';

/** 수신 이메일 등록·변경 화면이 생기기 전까지 보여 주는 임시 안내. */
export default function NewsletterEmailPage() {
  const navigate = useNavigate();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background px-6 text-center">
      <div className="space-y-2">
        <h1 className="text-xl font-semibold text-foreground">수신 이메일 변경은 준비 중이에요</h1>
        <p className="break-keep text-sm text-muted-foreground">
          곧 여기서 뉴스레터를 받을 이메일을 등록하거나 바꿀 수 있어요.
        </p>
      </div>
      <Button variant="outline" className="h-11" onClick={() => navigate(ROUTES.USER_SETTINGS)}>
        설정으로 돌아가기
      </Button>
    </div>
  );
}
