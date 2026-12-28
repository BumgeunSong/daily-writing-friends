import { AlertTriangle, ChevronLeft, Clock, Mail, RotateCw, X } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { NO_ACTION_ERROR_MESSAGE } from '@/shared/constants/errorMessages';
import { ROUTES } from '@/shared/constants/routes';
import { useAuth } from '@/shared/hooks/useAuth';
import { useNavigate } from '@/shared/navigation';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Skeleton } from '@/shared/ui/skeleton';
import { cn } from '@/shared/utils/cn';
import type { EmailChangeCommand } from '@/user/external/newsletterEmail.api';
import { useEmailChangeCommand, usePendingEmailChange } from '@/user/hooks/useNewsletterEmailChange';
import { useNewsletterState } from '@/user/hooks/useNewsletterSubscription';
import {
  isPlausibleEmail,
  isSameEmail,
  requestFailureMessage,
  resolveAddressRow,
  type AddressRowKind,
} from '@/user/utils/newsletterEmail';

/** 메일의 "다른 메일로 받기" 링크가 `?change=email`로 열면 이메일 변경 폼이 펼쳐진 채 시작한다. */
export const OPEN_EMAIL_FORM_QUERY = { key: 'change', value: 'email' } as const;

const TOAST = { position: 'bottom-center' } as const;
const ICON_BUTTON = 'size-11 text-muted-foreground';

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-5 shrink-0" role="img" aria-label="구글 계정 주소">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.5 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
      <path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3.1-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

function AddressIcon({ kind, isLoginAddress }: { kind: AddressRowKind; isLoginAddress: boolean }) {
  if (kind === 'needs-attention') {
    return <AlertTriangle className="size-5 shrink-0 text-orange-500" role="img" aria-label="확인이 필요한 주소" />;
  }
  return isLoginAddress ? <GoogleMark /> : <Mail className="size-5 shrink-0 text-muted-foreground" aria-hidden />;
}

interface EmailFormProps {
  hasEmail: boolean;
  currentEmail: string;
  isSending: boolean;
  onSubmit: (email: string) => void;
}

function EmailForm({ hasEmail, currentEmail, isSending, onSubmit }: EmailFormProps) {
  const [value, setValue] = useState('');
  const email = value.trim();
  const canSubmit = isPlausibleEmail(email) && !isSameEmail(email, currentEmail) && !isSending;

  return (
    <div className="space-y-3 border-b border-border/30 px-4 pb-4 pt-1">
      <Input
        type="email"
        inputMode="email"
        autoComplete="email"
        className="h-11"
        placeholder="name@example.com"
        aria-label="새로 받을 이메일"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <p className="break-keep text-[13px] leading-relaxed text-muted-foreground">
        {hasEmail
          ? '새 주소로 확인 메일을 보내요. 메일의 링크를 누르기 전까지는 지금 주소로 계속 받아요.'
          : '이 주소로 확인 메일을 보내요. 메일의 링크를 눌러야 등록돼요.'}
      </p>
      <Button type="button" variant="cta" className="h-11 w-full" disabled={!canSubmit} onClick={() => onSubmit(email)}>
        {isSending ? '보내는 중…' : '확인 메일 보내기'}
      </Button>
    </div>
  );
}

interface PendingRowProps {
  email: string;
  disabled: boolean;
  onResend: () => void;
  onCancel: () => void;
}

/** 확인을 기다리는 새 주소. 상태는 시계 아이콘으로만 알리고, 다시 보내기와 취소는 아이콘 버튼이다. */
function PendingRow({ email, disabled, onResend, onCancel }: PendingRowProps) {
  return (
    <div className="flex min-h-14 items-center gap-3 border-b border-border/30 pl-4 pr-1">
      <Clock className="size-5 shrink-0 text-orange-500" role="img" aria-label="확인을 기다리는 중" />
      <span className="min-w-0 flex-1 break-all text-base text-foreground">{email}</span>
      <Button variant="ghost" size="icon" className={ICON_BUTTON} aria-label="확인 메일 다시 보내기" disabled={disabled} onClick={onResend}>
        <RotateCw className="size-5" />
      </Button>
      <Button variant="ghost" size="icon" className={ICON_BUTTON} aria-label="이메일 변경 취소" disabled={disabled} onClick={onCancel}>
        <X className="size-5" />
      </Button>
    </div>
  );
}

/** 뉴스레터를 받을 이메일을 등록하거나 바꾸는 화면. 새 주소는 확인 메일의 링크를 눌러야 적용된다. */
export default function NewsletterEmailPage() {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const userId = currentUser?.uid;
  const state = useNewsletterState(userId);
  const pending = usePendingEmailChange(userId);
  const command = useEmailChangeCommand(userId);
  const [searchParams] = useSearchParams();
  const [isFormOpen, setFormOpen] = useState(() => searchParams.get(OPEN_EMAIL_FORM_QUERY.key) === OPEN_EMAIL_FORM_QUERY.value);

  const header = (
    <header className="flex h-14 items-center gap-1 border-b border-border/30 px-2">
      <Button variant="ghost" size="icon" className="size-11" aria-label="설정으로 돌아가기" onClick={() => navigate(ROUTES.USER_SETTINGS)}>
        <ChevronLeft className="size-5" />
      </Button>
      <h1 className="text-lg font-semibold text-foreground">뉴스레터</h1>
    </header>
  );

  if (state.isError || pending.isError) {
    return (
      <div className="min-h-screen bg-background">
        {header}
        <div className="space-y-3 px-4 py-8 text-center">
          <p className="break-keep text-sm text-muted-foreground">{NO_ACTION_ERROR_MESSAGE}</p>
          <Button variant="outline" className="h-11" onClick={() => void Promise.all([state.refetch(), pending.refetch()])}>
            다시 시도
          </Button>
        </div>
      </div>
    );
  }

  if (!state.data || pending.data === undefined) {
    return (
      <div className="min-h-screen bg-background" aria-busy="true">
        {header}
        <Skeleton className="m-4 h-14" />
      </div>
    );
  }

  const { email: currentEmail, hasEmail, status } = state.data;
  const pendingEmail = pending.data;
  const kind = resolveAddressRow({ currentEmail, status });
  const isLoginAddress = Boolean(currentUser?.email) && isSameEmail(currentUser?.email ?? '', currentEmail);

  const run = (input: EmailChangeCommand, onSuccess: () => void) =>
    command.mutate(input, {
      onSuccess: (outcome) => {
        if (outcome === 'sent' || outcome === 'canceled') onSuccess();
        else toast.error(requestFailureMessage(outcome), TOAST);
      },
      onError: () => toast.error(NO_ACTION_ERROR_MESSAGE, TOAST),
    });

  const requestChange = (email: string) =>
    run({ action: 'request', email }, () => {
      setFormOpen(false);
      toast.success(`${email}로 확인 메일을 보냈어요`, TOAST);
    });

  return (
    <div className="min-h-screen bg-background">
      {header}
      <main className="mx-auto max-w-md">
        <h2 className="px-4 pb-2 pt-6 text-[13px] font-medium text-muted-foreground">받을 이메일</h2>

        <button
          type="button"
          aria-expanded={isFormOpen}
          onClick={() => setFormOpen((open) => !open)}
          className="flex min-h-14 w-full items-center gap-3 border-b border-border/30 px-4 text-left"
        >
          <AddressIcon kind={kind} isLoginAddress={isLoginAddress} />
          <span className={cn('min-w-0 flex-1 break-all text-base', hasEmail ? 'text-foreground' : 'text-muted-foreground')}>
            {hasEmail ? currentEmail : '받을 이메일을 등록해 주세요'}
          </span>
          {kind === 'receiving' ? (
            <span role="img" aria-label="지금 이 주소로 받는 중" className="size-2.5 shrink-0 rounded-full bg-[hsl(var(--success))]" />
          ) : null}
        </button>

        {isFormOpen ? (
          <EmailForm
            hasEmail={hasEmail}
            currentEmail={currentEmail}
            isSending={command.isLoading}
            onSubmit={requestChange}
          />
        ) : null}

        {pendingEmail ? (
          <PendingRow
            email={pendingEmail}
            disabled={command.isLoading}
            onResend={() => run({ action: 'resend' }, () => toast.success('확인 메일을 다시 보냈어요', TOAST))}
            onCancel={() => run({ action: 'cancel' }, () => toast.success('이메일 변경을 취소했어요', TOAST))}
          />
        ) : null}
      </main>
    </div>
  );
}
