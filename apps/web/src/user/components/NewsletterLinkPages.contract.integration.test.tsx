import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import contract from '../../../../../contracts/newsletter-subscription.json';
import NewsletterConsentPage from './NewsletterConsentPage';
import NewsletterEmailConfirmPage from './NewsletterEmailConfirmPage';
import NewsletterUnsubscribePage from './NewsletterUnsubscribePage';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/utils/renderWithProviders';

/**
 * Seam under test: 메일 링크 페이지가 서버의 실제 응답을 받아 "버튼을 누른 직후" 어떤 화면을 보이는지.
 * 서버 응답은 계약 픽스처(서버 테스트가 같은 파일로 지킨다)를 그대로 내려준다.
 * 요청이 성공했는지가 아니라 사용자가 보는 화면을 단언한다.
 */

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';
const FUNCTION_URL = `${SUPABASE_URL}/functions/v1/newsletter-subscription`;

interface FixtureCase {
  name: string;
  request: { method: string; action?: string };
  response: { status: number; body: Record<string, unknown> };
}

function responseOf(name: string) {
  const found = (contract.cases as FixtureCase[]).find((c) => c.name === name);
  if (!found) throw new Error(`계약 픽스처에 없는 케이스: ${name}`);
  return HttpResponse.json(found.response.body, { status: found.response.status });
}

/** 열었을 때 GET 응답과, 버튼(action)별 POST 응답을 서버 계약에서 가져와 내려준다. */
function serveFromContract({ get, post }: { get: string; post: Record<string, string> }) {
  server.use(
    http.get(FUNCTION_URL, () => responseOf(get)),
    http.post(FUNCTION_URL, async ({ request }) => {
      const { action } = (await request.json()) as { action: string };
      return responseOf(post[action]);
    }),
  );
}

const INVALID_LINK_TITLE = '링크를 열 수 없어요';
const OPEN = { timeout: 8000 };

// 버튼 POST 성공 응답에는 purpose가 없다. 현재 웹은 이를 잘못된 링크로 본다. 고치면 it.fails를 it으로 바꾼다.
describe('메일 링크의 버튼을 누른 직후', () => {
  it.fails('동의 링크에서 "소식 메일 받기"를 누르면 완료 화면이 보이고 잘못된 링크 화면은 보이지 않는다', async () => {
    serveFromContract({
      get: 'GET 동의 링크는 purpose와 status를 돌려준다',
      post: { consent: 'POST 동의 버튼은 구독됨을 돌려준다' },
    });
    renderWithProviders(<NewsletterConsentPage />, { route: '/newsletter/consent?token=t' });

    await userEvent.click(await screen.findByRole('button', { name: '소식 메일 받기' }, OPEN));

    expect(await screen.findByText('이제 소식 메일을 보내 드릴게요')).toBeInTheDocument();
    expect(screen.queryByText(INVALID_LINK_TITLE)).not.toBeInTheDocument();
  });

  it.fails('수신 거부 링크에서 "수신 거부하기"를 누르면 완료 화면이 보이고, "다시 구독하기"를 누르면 다시 구독 화면이 보인다', async () => {
    serveFromContract({
      get: 'GET 수신 거부 링크는 현재 구독 상태를 돌려준다',
      post: {
        unsubscribe: 'POST 수신 거부 버튼은 수신 거부됨을 돌려준다',
        resubscribe: 'POST 다시 구독 버튼은 구독됨을 돌려준다',
      },
    });
    renderWithProviders(<NewsletterUnsubscribePage />, { route: '/newsletter/unsubscribe?token=t' });

    await userEvent.click(await screen.findByRole('button', { name: '수신 거부하기' }, OPEN));
    expect(await screen.findByText('수신을 거부했어요')).toBeInTheDocument();
    expect(screen.queryByText(INVALID_LINK_TITLE)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '다시 구독하기' }));
    expect(await screen.findByText('다시 구독했어요')).toBeInTheDocument();
    expect(screen.queryByText(INVALID_LINK_TITLE)).not.toBeInTheDocument();
  });

  it.fails('이메일 확인 링크에서 확인 버튼을 누르면 "받을 이메일을 바꿨어요"가 보이고 잘못된 링크 화면은 보이지 않는다', async () => {
    serveFromContract({
      get: 'GET 이메일 확인 링크는 대기 중인 새 주소를 함께 돌려준다',
      post: { confirm_email: 'POST 이메일 확인 버튼은 구독됨을 돌려준다' },
    });
    renderWithProviders(<NewsletterEmailConfirmPage />, { route: '/newsletter/email?token=t' });

    await userEvent.click(await screen.findByRole('button', { name: '확인하고 구독하기' }, OPEN));

    expect(await screen.findByText('받을 이메일을 바꿨어요')).toBeInTheDocument();
    expect(screen.queryByText(INVALID_LINK_TITLE)).not.toBeInTheDocument();
  });
});
