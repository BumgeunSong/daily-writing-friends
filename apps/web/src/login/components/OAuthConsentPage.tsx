import { Check, Info, Loader2, ShieldAlert, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { signOutUser } from '@/shared/auth/supabaseAuth';
import { ROUTES } from '@/shared/constants/routes';
import { useAuth } from '@/shared/hooks/useAuth';
import { useNavigate, useSearchParams } from '@/shared/navigation';
import { Button } from '@/shared/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card';
import { submitConsentDecision, type ConsentRequest } from '@/login/external/oauthConsent';
import { useConsentRequest } from '@/login/hooks/useConsentRequest';
import {
  classifyRedirect,
  describeScopes,
  leaveTo,
  toKoreanConsentError,
  truncateClientName,
  type RedirectTrust,
} from '@/login/utils/oauthConsent';

type Decision = 'approve' | 'deny';

interface DecisionControls {
  pending: Decision | null;
  error: string | null;
  /** 취소했지만 클라이언트로 돌아갈 수 없는 경우(웹 주소가 아님)에 true */
  cancelledWithoutRedirect: boolean;
  decide: (decision: Decision, options?: { redirect?: boolean }) => void;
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
          {truncateClientName(request.clientName)}’ 앱을 연결할 수 없어요. 매글프에 가입한 이메일과 같은 Google 계정으로
          로그인한 뒤, 연결하려던 앱에서 연결을 처음부터 다시 시작해 주세요.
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

/** 승인 뒤 돌아갈 수 없는 클라이언트(커스텀 스킴). 승인하면 서버만 승인되고 화면은 실패하므로 승인 전에 막는다. */
function UnsupportedClientView({
  request,
  scheme,
  controls,
}: {
  request: ConsentRequest;
  scheme: string;
  controls: DecisionControls;
}) {
  return (
    <>
      <CardHeader className='space-y-3 text-center'>
        <TriangleAlert className='mx-auto size-10 text-destructive' aria-hidden />
        <CardTitle className='text-balance break-keep text-xl font-semibold'>
          이 앱은 연결할 수 없어요
        </CardTitle>
      </CardHeader>
      <CardContent className='space-y-6'>
        <p className='text-center text-sm text-muted-foreground'>
          ‘{truncateClientName(request.clientName)}’ 앱은 웹 주소가 아닌{' '}
          {scheme ? <span className='font-medium text-foreground'>{scheme}://</span> : '알 수 없는'} 주소로
          돌아오려고 해요. 매글프는 Claude와 ChatGPT처럼 웹 주소로 돌아오는 앱만 연결할 수 있어요.
        </p>
        {controls.cancelledWithoutRedirect ? (
          <p role='status' className='text-center text-sm text-foreground'>
            연결을 취소했어요. 이 창을 닫아도 돼요.
          </p>
        ) : (
          <>
            {controls.error && <p className='text-sm text-destructive'>{controls.error}</p>}
            <Button
              variant='outline'
              className='min-h-[44px] w-full'
              disabled={controls.pending !== null}
              onClick={() => controls.decide('deny', { redirect: false })}
            >
              <PendingSpinner active={controls.pending === 'deny'} />
              연결 취소
            </Button>
          </>
        )}
      </CardContent>
    </>
  );
}

/** 승인하면 인증 코드가 가는 주소. 이름은 누구나 지을 수 있어서 이 주소가 신뢰의 단서다. */
function RedirectTarget({ trust }: { trust: Exclude<RedirectTrust, { kind: 'unsupported' }> }) {
  return (
    <div className='space-y-2'>
      <div className='rounded-md border border-border bg-muted/50 px-3 py-3 text-center'>
        <p className='text-xs text-muted-foreground'>허용하면 이 주소로 돌아가요</p>
        <p className='break-all text-lg font-bold text-foreground'>{trust.host}</p>
      </div>
      {trust.kind === 'known' ? (
        <p className='text-center text-xs text-muted-foreground'>{trust.product} 주소예요.</p>
      ) : (
        <div role='alert' className='flex items-start gap-2 rounded-md border border-destructive/50 px-3 py-2.5 text-sm text-destructive'>
          <ShieldAlert className='mt-0.5 size-4 shrink-0' aria-hidden />
          <p>
            Claude나 ChatGPT가 아닌 앱이에요. 직접 연결하려던 앱이 아니라면 거부해 주세요.
          </p>
        </div>
      )}
    </div>
  );
}

/** 허용한 앱은 기술적으로 내 계정 권한의 토큰을 갖는다. 글 쓰기·삭제는 DB에서 막혀 있지만 계정 설정은 막지 못한다. 겁주지 않고 사실만 적는다. */
function AccountAccessNotice() {
  return (
    <div className='flex items-start gap-2 rounded-md bg-muted/50 px-3 py-3 text-sm text-foreground'>
      <Info className='mt-0.5 size-4 shrink-0 text-muted-foreground' aria-hidden />
      <p className='break-keep'>
        <span className='font-medium'>알아 두세요.</span> 허용한 앱은 기술적으로 내 매글프 계정 권한을 갖게 돼요.
        글을 쓰거나 지우는 건 막혀 있지만, 비밀번호 같은 계정 설정은 바꿀 수 있어요. 직접 연결하려던 앱일 때만
        허용해 주세요.
      </p>
    </div>
  );
}

function ConsentView({
  request,
  trust,
  controls,
}: {
  request: ConsentRequest;
  trust: Exclude<RedirectTrust, { kind: 'unsupported' }>;
  controls: DecisionControls;
}) {
  const permissions = ['매글프에서 내가 쓴 글 읽기', '내가 참여한 기수의 글 읽기', ...describeScopes(request.scopes)];
  const busy = controls.pending !== null;

  return (
    <>
      <CardHeader className='space-y-2 text-center'>
        <CardTitle className='text-balance break-keep text-xl font-semibold tracking-tight md:text-2xl'>
          ‘{truncateClientName(request.clientName)}’ 앱이 매글프 접근을 요청해요
        </CardTitle>
      </CardHeader>
      <CardContent className='space-y-6'>
        <RedirectTarget trust={trust} />

        <div className='space-y-3'>
          <p className='text-sm font-medium text-foreground'>이 연결로 하려는 일</p>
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

        <AccountAccessNotice />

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
        <p className='text-center text-xs text-muted-foreground'>
          계정을 바꾸면 연결하려던 앱에서 연결을 다시 시작해야 해요.
        </p>
      </CardContent>
    </>
  );
}

function useDecisionControls(authorizationId: string | null): DecisionControls {
  const navigate = useNavigate();
  const [pending, setPending] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelledWithoutRedirect, setCancelledWithoutRedirect] = useState(false);

  const decide = (decision: Decision, { redirect = true } = {}) => {
    if (!authorizationId) return;
    setPending(decision);
    setError(null);
    submitConsentDecision(authorizationId, decision)
      .then((url) => {
        if (redirect) return leaveTo(url);
        setCancelledWithoutRedirect(true);
        setPending(null);
      })
      .catch((cause: unknown) => {
        setError(toKoreanConsentError(cause));
        setPending(null);
      });
  };

  const switchAccount = () => {
    // 승인 요청은 처음 조회한 계정에 묶여 다른 계정으로는 이어갈 수 없다. 돌아올 주소를 저장하지 않는다.
    signOutUser()
      .then(() => navigate(ROUTES.LOGIN, { replace: true }))
      .catch(() => setError('로그아웃하지 못했어요. 잠시 후 다시 시도해 주세요.'));
  };

  return { pending, error, cancelledWithoutRedirect, decide, switchAccount };
}

function ReadyView({ request, controls }: { request: ConsentRequest; controls: DecisionControls }) {
  const trust = classifyRedirect(request.redirectUri);
  if (trust.kind === 'unsupported') {
    return <UnsupportedClientView request={request} scheme={trust.scheme} controls={controls} />;
  }
  return <ConsentView request={request} trust={trust} controls={controls} />;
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
      {state.status === 'ready' && !state.isMember && <NonMemberView request={state.request} controls={controls} />}
      {state.status === 'ready' && state.isMember && <ReadyView request={state.request} controls={controls} />}
    </Shell>
  );
}
