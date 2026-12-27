import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as Sentry from '@sentry/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import NewsletterEmailConfirmPage from './NewsletterEmailConfirmPage';
import { classifyFailure } from '@/shared/model/failureKind';
import { server } from '@/test/msw/server';
import { withProviders } from '@/test/utils/withProviders';

/**
 * Seam under test: 확인 링크 페이지가 함수(GET 상태 확인, POST 확정)의 실패를 어떻게 알리는지.
 * 서버 장애는 정해진 문구, 링크 문제(4xx)는 "링크를 열 수 없어요"로 갈린다.
 */

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';
const FUNCTION_URL = `${SUPABASE_URL}/functions/v1/newsletter-subscription`;
const DEFECT_MESSAGE = '잠시 문제가 생겼어요. 다시 시도해주세요. 그래도 문제가 계속되면 주인장에게 알려주세요';
const FIRST_PAINT = { timeout: 8000 };

function renderPage() {
  const { Wrapper } = withProviders();
  return render(
    <MemoryRouter initialEntries={['/newsletter/email?token=t']}>
      <Wrapper>
        <NewsletterEmailConfirmPage />
      </Wrapper>
    </MemoryRouter>,
  );
}

describe('NewsletterEmailConfirmPage', () => {
  beforeEach(() => vi.mocked(Sentry.captureException).mockClear());

  it('상태 확인이 서버 오류(500)로 실패하면 정해진 문구와 다시 시도를 보인다', async () => {
    server.use(http.get(FUNCTION_URL, () => HttpResponse.json({ error: 'internal' }, { status: 500 })));
    renderPage();

    expect(await screen.findByText(DEFECT_MESSAGE, undefined, FIRST_PAINT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
  });

  it('링크가 잘못됐다는 응답(4xx)은 정해진 문구가 아니라 링크 안내로 보인다', async () => {
    server.use(http.get(FUNCTION_URL, () => HttpResponse.json({ error: 'invalid_token' }, { status: 400 })));
    renderPage();

    expect(await screen.findByText('링크를 열 수 없어요', undefined, FIRST_PAINT)).toBeInTheDocument();
    expect(screen.queryByText(DEFECT_MESSAGE)).not.toBeInTheDocument();
  });

  it('확정 버튼이 서버 오류로 실패하면 같은 화면에서 정해진 문구를 보이고 다시 누를 수 있다', async () => {
    server.use(
      http.get(FUNCTION_URL, () =>
        HttpResponse.json({ purpose: 'email_change', status: 'subscribed', email: 'new@test.local' }),
      ),
      http.post(FUNCTION_URL, () => HttpResponse.json({ error: 'internal' }, { status: 500 })),
    );
    renderPage();
    const user = userEvent.setup({ delay: null });

    await user.click(await screen.findByRole('button', { name: '이 주소로 받기' }, FIRST_PAINT));

    expect(await screen.findByText(DEFECT_MESSAGE, undefined, FIRST_PAINT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '이 주소로 받기' })).toBeEnabled();
  });

  it('서버 오류는 상태 코드만 담은 결함으로 보고하고 토큰이 든 URL은 싣지 않는다', async () => {
    server.use(http.get(FUNCTION_URL, () => HttpResponse.json({ error: 'internal' }, { status: 500 })));
    renderPage();
    await screen.findByText(DEFECT_MESSAGE, undefined, FIRST_PAINT);

    const [failure, hint] = vi.mocked(Sentry.captureException).mock.calls[0];
    expect(classifyFailure(failure)).toBe('defect');
    expect(hint).toMatchObject({ level: 'error' });
    expect(String((failure as Error).message)).toBe('newsletter-subscription: server error status=500');
  });

  it('응답 없이 끊긴 요청은 환경 실패로 경고 수준 보고하고 같은 문구를 보인다', async () => {
    server.use(http.get(FUNCTION_URL, () => HttpResponse.error()));
    renderPage();

    expect(await screen.findByText(DEFECT_MESSAGE, undefined, FIRST_PAINT)).toBeInTheDocument();
    const [failure, hint] = vi.mocked(Sentry.captureException).mock.calls[0];
    expect(classifyFailure(failure)).toBe('environment');
    expect(hint).toMatchObject({ level: 'warning' });
  });

  it('링크 문제(4xx)는 보고하지 않는다', async () => {
    server.use(http.get(FUNCTION_URL, () => HttpResponse.json({ error: 'invalid_token' }, { status: 400 })));
    renderPage();
    await screen.findByText('링크를 열 수 없어요', undefined, FIRST_PAINT);

    expect(Sentry.captureException).not.toHaveBeenCalled();
  });
});
