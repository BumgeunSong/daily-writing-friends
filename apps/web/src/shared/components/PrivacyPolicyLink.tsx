import { ROUTES } from '@/shared/constants/routes';
import { Link } from '@/shared/navigation';

/** 로그인 전 화면 하단에 두는 작은 개인정보 처리방침 링크. */
export function PrivacyPolicyLink() {
  return (
    <p className="py-4 text-center text-xs text-muted-foreground">
      <Link to={ROUTES.PRIVACY} className="underline underline-offset-2 hover:text-foreground">
        개인정보 처리방침
      </Link>
    </p>
  );
}
