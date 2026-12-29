import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { inRouterStub } from '@/test/utils/routerStub';
import { describe, expect, it } from 'vitest';

import NewsletterConsentPage from './NewsletterConsentPage';
import NewsletterEmailConfirmPage from './NewsletterEmailConfirmPage';
import NewsletterUnsubscribePage from './NewsletterUnsubscribePage';
import { server } from '@/test/msw/server';
import { withProviders } from '@/test/utils/withProviders';

/**
 * Seam under test: 메일 링크 페이지가 함수의 실제 응답 모양에 맞게 화면을 정하는지.
 * GET 조회 응답에는 purpose가 있고, 버튼 POST 응답에는 purpose 없이 {status}만 있다.
 * 성공한 버튼 처리가 "링크를 열 수 없어요"로 덮이지 않아야 한다.
 */

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';
const FUNCTION_URL = `${SUPABASE_URL}/functions/v1/newsletter-subscription`;
const FIRST_PAINT = { timeout: 8000 };

function renderPage(page: React.ReactElement, path: string) {
  const { Wrapper } = withProviders();
  return render(
    inRouterStub(
      <Wrapper>{page}</Wrapper>,
      { initialEntries: [path] },
    ),
  );
}

function serve(inspect: Record<string, unknown>, applied: Record<string, unknown>) {
  const posted: unknown[] = [];
  server.use(
    http.get(FUNCTION_URL, () => HttpResponse.json(inspect)),
    http.post(FUNCTION_URL, async ({ request }) => {
      posted.push(await request.json());
      return HttpResponse.json(applied);
    }),
  );
  return posted;
}

describe('메일 링크 페이지의 버튼 처리 성공', () => {
  it('이메일 확인: 확정이 성공하면 완료 화면을 유지하고 링크 오류로 덮지 않는다', async () => {
    const posted = serve(
      { purpose: 'email_change', status: 'subscribed', email: 'new@test.local' },
      { status: 'subscribed' },
    );
    renderPage(<NewsletterEmailConfirmPage />, '/newsletter/email?token=t');
    const user = userEvent.setup({ delay: null });

    await user.click(await screen.findByRole('button', { name: '이 주소로 받기' }, FIRST_PAINT));

    expect(await screen.findByText('받을 이메일을 바꿨어요', undefined, FIRST_PAINT)).toBeInTheDocument();
    expect(screen.queryByText('링크를 열 수 없어요')).not.toBeInTheDocument();
    expect(posted).toEqual([{ token: 't', action: 'confirm_email' }]);
  });

  it('동의: 성공하면 완료 화면을 보인다', async () => {
    serve({ purpose: 'consent', status: 'none' }, { status: 'subscribed' });
    renderPage(<NewsletterConsentPage />, '/newsletter/consent?token=t');
    const user = userEvent.setup({ delay: null });

    await user.click(await screen.findByRole('button', { name: '소식 메일 받기' }, FIRST_PAINT));

    expect(await screen.findByText('이제 소식 메일을 보내 드릴게요', undefined, FIRST_PAINT)).toBeInTheDocument();
  });

  it('수신 거부: 성공하면 완료 화면을 보이고 다시 구독도 성공한다', async () => {
    serve({ purpose: 'unsubscribe', status: 'subscribed' }, { status: 'unsubscribed' });
    renderPage(<NewsletterUnsubscribePage />, '/newsletter/unsubscribe?token=t');
    const user = userEvent.setup({ delay: null });

    await user.click(await screen.findByRole('button', { name: '수신 거부하기' }, FIRST_PAINT));
    expect(await screen.findByText('수신을 거부했어요', undefined, FIRST_PAINT)).toBeInTheDocument();

    server.use(http.post(FUNCTION_URL, () => HttpResponse.json({ status: 'subscribed' })));
    await user.click(screen.getByRole('button', { name: '다시 구독하기' }));
    expect(await screen.findByText('다시 구독했어요', undefined, FIRST_PAINT)).toBeInTheDocument();
  });

  it('조회 응답에 용도가 없으면 링크를 열 수 없는 화면이다', async () => {
    serve({ status: 'subscribed' }, {});
    renderPage(<NewsletterEmailConfirmPage />, '/newsletter/email?token=t');

    expect(await screen.findByText('링크를 열 수 없어요', undefined, FIRST_PAINT)).toBeInTheDocument();
  });

  it.each([
    ['이미 사용했거나 대체된 링크(410)', 410, { error: 'stale' }, '링크를 열 수 없어요'],
    ['받을 이메일이 없는 계정(422)', 422, { error: 'no_email' }, '받을 이메일이 등록되어 있지 않아요'],
  ])('동의 버튼이 %s로 거절되면 성공 화면이 아니라 거절 사유 화면이다', async (_name, status, body, title) => {
    server.use(
      http.get(FUNCTION_URL, () => HttpResponse.json({ purpose: 'consent', status: 'none' })),
      http.post(FUNCTION_URL, () => HttpResponse.json(body, { status })),
    );
    renderPage(<NewsletterConsentPage />, '/newsletter/consent?token=t');
    const user = userEvent.setup({ delay: null });

    await user.click(await screen.findByRole('button', { name: '소식 메일 받기' }, FIRST_PAINT));

    expect(await screen.findByText(title, undefined, FIRST_PAINT)).toBeInTheDocument();
    expect(screen.queryByText('이제 소식 메일을 보내 드릴게요')).not.toBeInTheDocument();
  });
});
