import { Check, Loader2, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { signOutUser } from '@/shared/auth/supabaseAuth';
import { ROUTES } from '@/shared/constants/routes';
import { useAuth } from '@/shared/hooks/useAuth';
import { SESSION_KEYS, sessionStore } from '@/shared/lib/storage';
import { useNavigate, useSearchParams } from '@/shared/navigation';
import { Button } from '@/shared/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card';
import { submitConsentDecision, type ConsentRequest } from '@/login/external/oauthConsent';
import { useConsentRequest } from '@/login/hooks/useConsentRequest';
import { describeScopes, leaveTo, redirectHost } from '@/login/utils/oauthConsent';

type Decision = 'approve' | 'deny';

interface DecisionControls {
  pending: Decision | null;
  error: string | null;
  decide: (decision: Decision) => void;
  switchAccount: () => void;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className='flex min-h-screen items-center justify-center bg-background px-3 md:px-4'>
      <Card className='reading-shadow w-full max-w-md border-border/50'>{children}</Card>
    </div>
  );
}

function PendingSpinner({ active }: { active: boolean }) {
  return active ? <Loader2 className='size-4 animate-spin' /> : null;
}

function LoadingView() {
  return (
    <CardContent className='flex flex-col items-center gap-3 py-16'>
      <Loader2 className='size-8 animate-spin text-primary' />
      <p className='text-sm text-muted-foreground'>승인 요청을 확인하고 있어요</p>
    </CardContent>
  );
}

function ErrorView({ message }: { message: string }) {
  const navigate = useNavigate();
  return (
    <>
      <CardHeader className='text-center'>
        <CardTitle className='text-xl font-semibold'>연결할 수 없어요</CardTitle>
      </CardHeader>
      <CardContent className='space-y-4'>
        <p role='alert' className='text-center text-sm text-muted-foreground'>
          {message}
        </p>
        <Button variant='outline' className='min-h-[44px] w-full' onClick={() => navigate(ROUTES.BOARDS)}>
          매글프로 돌아가기
        </Button>
      </CardContent>
    </>
  );
}

/** 가입 이메일과 일치하지 않는 Google 계정 등, 매글프 참여 기록이 없는 계정. 허용 버튼을 두지 않는다. */
function NonMemberView({ request, controls }: { request: ConsentRequest; controls: DecisionControls }) {
  return (
    <>
      <CardHeader className='space-y-3 text-center'>
        <TriangleAlert className='mx-auto size-10 text-destructive' aria-hidden />
        <CardTitle className='text-balance break-keep text-xl font-semibold'>
          매글프 참여 기록이 없는 계정이에요
        </CardTitle>
      </CardHeader>
      <CardContent className='space-y-6'>
        <p className='text-center text-sm text-muted-foreground'>
          <span className='font-medium text-foreground'>{request.accountEmail}</span> 계정으로는 ‘
          {request.clientName}’ 앱을 연결할 수 없어요. 매글프에 가입한 이메일과 같은 Google 계정으로
          다시 로그인해 주세요.
        </p>
        {controls.error && <p className='text-sm text-destructive'>{controls.error}</p>}
        <div className='space-y-2'>
          <Button className='min-h-[44px] w-full' onClick={controls.switchAccount}>
            다른 계정으로 로그인
          </Button>
          <Button
            variant='outline'
            className='min-h-[44px] w-full'
            disabled={controls.pending !== null}
            onClick={() => controls.decide('deny')}
          >
            <PendingSpinner active={controls.pending === 'deny'} />
            연결 취소
          </Button>
        </div>
      </CardContent>
    </>
  );
}

function ConsentView({ request, controls }: { request: ConsentRequest; controls: DecisionControls }) {
  const permissions = ['매글프에서 내가 쓴 글 읽기', '내가 참여한 기수의 글 읽기', ...describeScopes(request.scopes)];
  const busy = controls.pending !== null;

  return (
    <>
      <CardHeader className='space-y-2 text-center'>
        <p className='text-sm text-muted-foreground'>{redirectHost(request.redirectUri)}</p>
        <CardTitle className='text-balance break-keep text-xl font-semibold tracking-tight md:text-2xl'>
          ‘{request.clientName}’ 앱이 매글프 접근을 요청해요
        </CardTitle>
      </CardHeader>
      <CardContent className='space-y-6'>
        <div className='space-y-3'>
          <p className='text-sm font-medium text-foreground'>이 앱이 할 수 있는 일</p>
          <ul className='space-y-2'>
            {permissions.map((permission) => (
              <li key={permission} className='flex items-start gap-2 text-sm text-foreground'>
                <Check className='mt-0.5 size-4 shrink-0 text-primary' aria-hidden />
                {permission}
              </li>
            ))}
          </ul>
          <p className='text-xs text-muted-foreground'>비공개로 쓴 다른 사람의 글은 볼 수 없어요.</p>
        </div>

        {controls.error && (
          <p role='alert' className='text-sm text-destructive'>
            {controls.error}
          </p>
        )}

        <div className='space-y-2'>
          <Button className='min-h-[44px] w-full' disabled={busy} onClick={() => controls.decide('approve')}>
            <PendingSpinner active={controls.pending === 'approve'} />
            허용
          </Button>
          <Button
            variant='outline'
            className='min-h-[44px] w-full'
            disabled={busy}
            onClick={() => controls.decide('deny')}
          >
            <PendingSpinner active={controls.pending === 'deny'} />
            거부
          </Button>
        </div>

        <p className='text-center text-xs text-muted-foreground'>
          {request.accountEmail} 계정으로 로그인되어 있어요.{' '}
          <button type='button' className='underline underline-offset-2' onClick={controls.switchAccount}>
            다른 계정 사용
          </button>
        </p>
      </CardContent>
    </>
  );
}

function useDecisionControls(authorizationId: string | null): DecisionControls {
  const navigate = useNavigate();
  const [pending, setPending] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);

  const decide = (decision: Decision) => {
    if (!authorizationId) return;
    setPending(decision);
    setError(null);
    submitConsentDecision(authorizationId, decision)
      .then(leaveTo)
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : '처리하지 못했어요. 잠시 후 다시 시도해 주세요.');
        setPending(null);
      });
  };

  const switchAccount = () => {
    if (authorizationId) {
      sessionStore.set(SESSION_KEYS.RETURN_TO, `${ROUTES.OAUTH_CONSENT}?authorization_id=${authorizationId}`);
    }
    signOutUser()
      .then(() => navigate(ROUTES.LOGIN, { replace: true }))
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : '로그아웃하지 못했어요.'));
  };

  return { pending, error, decide, switchAccount };
}

export default function OAuthConsentPage() {
  const [searchParams] = useSearchParams();
  const authorizationId = searchParams.get('authorization_id');
  const { currentUser } = useAuth();
  const state = useConsentRequest(authorizationId, currentUser?.uid);
  const controls = useDecisionControls(authorizationId);

  return (
    <Shell>
      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView message={state.message} />}
      {state.status === 'ready' && state.isMember && <ConsentView request={state.request} controls={controls} />}
      {state.status === 'ready' && !state.isMember && <NonMemberView request={state.request} controls={controls} />}
    </Shell>
  );
}
