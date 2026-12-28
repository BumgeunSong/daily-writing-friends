import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { signOutUser } from '@/shared/auth/supabaseAuth';
import { initAnalytics } from '@/shared/lib/analytics';
import { fakeEnv, fakePosthog, fakeUserAgent } from '@/test/doubles';
import { server } from '@/test/msw/server';
import { ONBOARDING_EMAIL, stubOnboardingBackend } from '@/test/utils/onboardingAnalyticsBackend';
import { withProviders } from '@/test/utils/withProviders';
import LoginPage from './LoginPage';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';

fakeEnv({
  PROD: true,
  VITE_POSTHOG_KEY: 'phc_test_key',
  VITE_POSTHOG_HOST: 'https://eu.i.posthog.com',
});
const posthog = fakePosthog();

function renderLogin() {
  const { Wrapper } = withProviders();
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Wrapper>
        <Routes>
          <Route path='/login' element={<LoginPage />} />
          <Route path='/boards' element={<div>boards-sentinel</div>} />
        </Routes>
      </Wrapper>
    </MemoryRouter>,
  );
}

async function submitEmailLogin(
  user: ReturnType<typeof userEvent.setup>,
  email: string,
  password: string,
) {
  await screen.findByLabelText('이메일');
  await user.type(screen.getByLabelText('이메일'), email);
  await user.type(screen.getByLabelText('비밀번호'), password);
  await user.click(screen.getByRole('button', { name: '이메일로 로그인' }));
}

beforeEach(async () => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  stubOnboardingBackend({ userPatches: 0, waitlistPosts: 0 });
  await initAnalytics();
});

afterEach(async () => {
  await act(async () => {
    await signOutUser();
  });
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('로그인 퍼널 이벤트', () => {
  it('이메일 로그인이 성공하면 login_started를 한 번만 보내고 login_failed를 보내지 않는다', async () => {
    const user = userEvent.setup({ delay: null });
    renderLogin();

    await submitEmailLogin(user, ONBOARDING_EMAIL, 'pw');

    expect(await screen.findByText('boards-sentinel')).toBeInTheDocument();
    expect(posthog.sentEvents).toEqual([
      { event: 'login_started', properties: { method: 'email' } },
    ]);
  });

  it('이메일 로그인이 자격 증명 오류로 실패하면 login_failed를 enum reason으로 보낸다', async () => {
    server.use(
      http.post(`${SUPABASE_URL}/auth/v1/token`, () =>
        HttpResponse.json(
          { error: 'invalid_grant', error_description: 'Invalid login credentials' },
          { status: 400 },
        ),
      ),
    );
    const user = userEvent.setup({ delay: null });
    renderLogin();

    await submitEmailLogin(user, ONBOARDING_EMAIL, 'wrong-password');

    expect(
      await screen.findByText('이메일 또는 비밀번호가 올바르지 않습니다.'),
    ).toBeInTheDocument();
    expect(posthog.sentEvents).toEqual([
      { event: 'login_started', properties: { method: 'email' } },
      { event: 'login_failed', properties: { method: 'email', reason: 'invalid_credentials' } },
    ]);
  });

  it('이메일 로그인이 예기치 않은 오류로 실패하면 원문 대신 unknown을 보낸다', async () => {
    server.use(
      http.post(`${SUPABASE_URL}/auth/v1/token`, () =>
        HttpResponse.json(
          { error: 'server_error', error_description: '알 수 없는 내부 오류 me@example.com' },
          { status: 400 },
        ),
      ),
    );
    const user = userEvent.setup({ delay: null });
    renderLogin();

    await submitEmailLogin(user, ONBOARDING_EMAIL, 'pw');

    expect(
      await screen.findByText('로그인에 실패했습니다. 잠시 후 다시 시도해주세요.'),
    ).toBeInTheDocument();
    expect(posthog.sentEvents).toEqual([
      { event: 'login_started', properties: { method: 'email' } },
      { event: 'login_failed', properties: { method: 'email', reason: 'unknown' } },
    ]);
    expect(JSON.stringify(posthog.sentEvents)).not.toContain('me@example.com');
  });
});

describe('구글 로그인 퍼널 이벤트', () => {
  fakeUserAgent({ userAgent: 'Mozilla/5.0 KAKAOTALK 10.0' });

  it('구글 로그인 시작이 실패하면 login_started와 oauth_error 실패를 한 번씩 보낸다', async () => {
    const user = userEvent.setup({ delay: null });
    renderLogin();

    await user.click(await screen.findByRole('button', { name: '구글로 로그인하기' }));

    expect(
      await screen.findByText(/카카오톡 인앱 브라우저에서는 로그인할 수 없습니다/),
    ).toBeInTheDocument();
    expect(posthog.sentEvents).toEqual([
      { event: 'login_started', properties: { method: 'google' } },
      { event: 'login_failed', properties: { method: 'google', reason: 'oauth_error' } },
    ]);
  });
});
