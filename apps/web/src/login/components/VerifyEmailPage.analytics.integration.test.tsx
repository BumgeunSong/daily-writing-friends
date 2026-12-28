import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { initAnalytics } from '@/shared/lib/analytics';
import { fakeEnv, fakePosthog } from '@/test/doubles';
import { server } from '@/test/msw/server';
import VerifyEmailPage from './VerifyEmailPage';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';

fakeEnv({
  PROD: true,
  VITE_POSTHOG_KEY: 'phc_test_key',
  VITE_POSTHOG_HOST: 'https://eu.i.posthog.com',
});
const posthog = fakePosthog();

function renderVerifyEmail() {
  return render(
    <MemoryRouter
      initialEntries={[{ pathname: '/verify-email', state: { email: 'verify@example.com' } }]}
    >
      <Routes>
        <Route path='/verify-email' element={<VerifyEmailPage />} />
        <Route path='/join/onboarding' element={<div>onboarding-sentinel</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(async () => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  await initAnalytics();
});

describe('이메일 OTP 퍼널 이벤트', () => {
  it('잘못된 OTP를 확인하면 login_started와 otp_invalid 실패를 한 번씩 보낸다', async () => {
    server.use(
      http.post(`${SUPABASE_URL}/auth/v1/verify`, () =>
        HttpResponse.json(
          { error_code: 'otp_expired', msg: 'Token has expired or is invalid' },
          { status: 403 },
        ),
      ),
    );
    const user = userEvent.setup({ delay: null });
    renderVerifyEmail();

    await user.type(screen.getByLabelText('인증 코드'), '123456');
    await user.click(screen.getByRole('button', { name: '인증 확인' }));

    expect(await screen.findByText(/올바르지 않거나 만료/)).toBeInTheDocument();
    await waitFor(() => {
      expect(posthog.sentEvents).toEqual([
        { event: 'login_started', properties: { method: 'email' } },
        { event: 'login_failed', properties: { method: 'email', reason: 'otp_invalid' } },
      ]);
    });
  });
});
