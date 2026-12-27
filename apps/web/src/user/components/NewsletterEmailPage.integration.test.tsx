import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import NewsletterEmailPage from './NewsletterEmailPage';
import { Toaster } from '@/shared/ui/sonner';
import { server } from '@/test/msw/server';
import { withProviders } from '@/test/utils/withProviders';

/**
 * Seam under test: 받을 이메일 화면이 서버 응답(대기 중인 변경, 함수의 거절)에 따라
 * 어떤 행과 안내를 보이는지. 조회와 함수 호출은 HTTP 층(MSW)에서 흉내 내 실제 매핑 경로를 지난다.
 */

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';
const FUNCTION_URL = `${SUPABASE_URL}/functions/v1/newsletter-email-change`;

vi.mock('@/shared/hooks/useAuth', async () => {
  const actual = await vi.importActual<typeof import('@/shared/hooks/useAuth')>('@/shared/hooks/useAuth');
  return {
    ...actual,
    useAuth: () => ({
      currentUser: { uid: 'alice', email: 'alice@test.local', displayName: 'Alice', photoURL: null },
      loading: false,
    }),
    AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  };
});

/** 첫 렌더는 지연 import와 조회가 겹쳐 느릴 수 있어 첫 조회 대기는 기본값보다 길게 둔다. */
const FIRST_PAINT = { timeout: 8000 };

const DEFECT_MESSAGE = '잠시 문제가 생겼어요. 다시 시도해주세요. 그래도 문제가 계속되면 주인장에게 알려주세요';

function seedReads({ email = 'alice@test.local', status = 'subscribed', pending = null as string | null } = {}) {
  server.use(
    http.get(`${SUPABASE_URL}/rest/v1/newsletter_subscriptions`, () => HttpResponse.json(status ? [{ status }] : [])),
    http.get(`${SUPABASE_URL}/rest/v1/users`, () => HttpResponse.json([{ email }])),
    http.get(`${SUPABASE_URL}/rest/v1/newsletter_email_changes`, () =>
      HttpResponse.json(pending ? [{ new_email: pending }] : []),
    ),
  );
}

function renderPage() {
  const { Wrapper } = withProviders();
  return render(
    <MemoryRouter>
      <Wrapper>
        <NewsletterEmailPage />
        <Toaster />
      </Wrapper>
    </MemoryRouter>,
  );
}

describe('NewsletterEmailPage', () => {
  it('확인 대기 주소는 이전 주소 아래에 아이콘 버튼과 함께 보이고 텍스트 뱃지는 없다', async () => {
    seedReads({ pending: 'new@test.local' });
    renderPage();

    expect(await screen.findByText('new@test.local', undefined, FIRST_PAINT)).toBeInTheDocument();
    expect(screen.getByText('alice@test.local')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '확인을 기다리는 중' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '확인 메일 다시 보내기' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '이메일 변경 취소' })).toBeInTheDocument();
    expect(screen.queryByText(/확인 대기/)).not.toBeInTheDocument();
  });

  it('같은 주소나 잘못된 주소로는 보내기가 눌리지 않는다', async () => {
    seedReads();
    renderPage();
    const user = userEvent.setup({ delay: null });

    await user.click(await screen.findByRole('button', { name: /alice@test\.local/ }, FIRST_PAINT));
    const send = screen.getByRole('button', { name: '확인 메일 보내기' });
    const input = screen.getByRole('textbox', { name: '새로 받을 이메일' });

    await user.type(input, 'ALICE@test.local');
    expect(send).toBeDisabled();
    await user.clear(input);
    await user.type(input, 'not-an-email');
    expect(send).toBeDisabled();
    await user.clear(input);
    await user.type(input, 'new@test.local');
    expect(send).toBeEnabled();
  });

  it('새 주소를 보내면 함수에 그 주소로 요청하고 폼을 닫는다', async () => {
    seedReads();
    const bodies: unknown[] = [];
    server.use(
      http.post(FUNCTION_URL, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ outcome: 'sent', email: 'new@test.local' });
      }),
    );
    renderPage();
    const user = userEvent.setup({ delay: null });

    await user.click(await screen.findByRole('button', { name: /alice@test\.local/ }, FIRST_PAINT));
    await user.type(screen.getByRole('textbox', { name: '새로 받을 이메일' }), 'new@test.local');
    await user.click(screen.getByRole('button', { name: '확인 메일 보내기' }));

    expect(await screen.findByRole('button', { name: /alice@test\.local/, expanded: false }, FIRST_PAINT)).toBeInTheDocument();
    expect(bodies).toEqual([{ action: 'request', email: 'new@test.local' }]);
  });

  it('간격 제한(429)은 오류가 아니라 안내로 보이고 폼은 열려 있다', async () => {
    seedReads();
    server.use(http.post(FUNCTION_URL, () => HttpResponse.json({ error: 'throttled' }, { status: 429 })));
    renderPage();
    const user = userEvent.setup({ delay: null });

    await user.click(await screen.findByRole('button', { name: /alice@test\.local/ }, FIRST_PAINT));
    await user.type(screen.getByRole('textbox', { name: '새로 받을 이메일' }), 'new@test.local');
    await user.click(screen.getByRole('button', { name: '확인 메일 보내기' }));

    expect(await screen.findByText('잠시 뒤에 다시 시도해 주세요', undefined, FIRST_PAINT)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '새로 받을 이메일' })).toBeInTheDocument();
  });

  it('메일 발송 실패(502)는 다시 시도 안내를 보이고 폼을 닫지 않는다', async () => {
    seedReads();
    server.use(http.post(FUNCTION_URL, () => HttpResponse.json({ error: 'mail_failed' }, { status: 502 })));
    renderPage();
    const user = userEvent.setup({ delay: null });

    await user.click(await screen.findByRole('button', { name: /alice@test\.local/ }, FIRST_PAINT));
    await user.type(screen.getByRole('textbox', { name: '새로 받을 이메일' }), 'new@test.local');
    await user.click(screen.getByRole('button', { name: '확인 메일 보내기' }));

    expect(await screen.findByText('메일을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요', undefined, FIRST_PAINT)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '새로 받을 이메일' })).toBeInTheDocument();
  });

  it('이메일이 없으면 등록 안내와 경고 아이콘을 보인다', async () => {
    seedReads({ email: '', status: '' });
    renderPage();

    expect(await screen.findByText('받을 이메일을 등록해 주세요', undefined, FIRST_PAINT)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '확인이 필요한 주소' })).toBeInTheDocument();
  });

  it('조회가 실패하면 빈 화면 대신 다시 시도를 보인다', async () => {
    server.use(http.get(`${SUPABASE_URL}/rest/v1/newsletter_subscriptions`, () => HttpResponse.json({ message: 'boom' }, { status: 500 })));
    seedErrorRest();
    renderPage();

    expect(await screen.findByRole('button', { name: '다시 시도' }, FIRST_PAINT)).toBeInTheDocument();
    expect(screen.getByText(DEFECT_MESSAGE)).toBeInTheDocument();
  });

  it.each([
    ['서버 오류(500)', 500, { error: 'internal' }],
    ['메일 발송 실패(502)', 502, { error: 'mail_failed' }],
  ])('요청이 %s로 실패하면 정해진 문구를 보이고 폼은 열려 있다', async (_name, status, body) => {
    seedReads();
    server.use(http.post(FUNCTION_URL, () => HttpResponse.json(body, { status })));
    renderPage();
    const user = userEvent.setup({ delay: null });

    await user.click(await screen.findByRole('button', { name: /alice@test\.local/ }, FIRST_PAINT));
    await user.type(screen.getByRole('textbox', { name: '새로 받을 이메일' }), 'new@test.local');
    await user.click(screen.getByRole('button', { name: '확인 메일 보내기' }));

    expect(await screen.findByText(DEFECT_MESSAGE, undefined, FIRST_PAINT)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '새로 받을 이메일' })).toBeInTheDocument();
  });

  it.each([
    ['다시 보내기', '확인 메일 다시 보내기'],
    ['취소', '이메일 변경 취소'],
  ])('%s가 서버 오류로 실패해도 정해진 문구를 보이고 대기 행은 남는다', async (_name, buttonName) => {
    seedReads({ pending: 'new@test.local' });
    server.use(http.post(FUNCTION_URL, () => HttpResponse.json({ error: 'internal' }, { status: 500 })));
    renderPage();
    const user = userEvent.setup({ delay: null });

    await user.click(await screen.findByRole('button', { name: buttonName }, FIRST_PAINT));

    expect(await screen.findByText(DEFECT_MESSAGE, undefined, FIRST_PAINT)).toBeInTheDocument();
    expect(screen.getByText('new@test.local')).toBeInTheDocument();
  });

  it('입력 문제(잘못된 주소, 422)는 정해진 문구 대신 구체적인 안내를 보인다', async () => {
    seedReads();
    server.use(http.post(FUNCTION_URL, () => HttpResponse.json({ error: 'invalid_email' }, { status: 422 })));
    renderPage();
    const user = userEvent.setup({ delay: null });

    await user.click(await screen.findByRole('button', { name: /alice@test\.local/ }, FIRST_PAINT));
    await user.type(screen.getByRole('textbox', { name: '새로 받을 이메일' }), 'new@test.local');
    await user.click(screen.getByRole('button', { name: '확인 메일 보내기' }));

    expect(await screen.findByText('이메일 주소를 확인해 주세요', undefined, FIRST_PAINT)).toBeInTheDocument();
    expect(screen.queryByText(DEFECT_MESSAGE)).not.toBeInTheDocument();
  });
});

function seedErrorRest() {
  server.use(
    http.get(`${SUPABASE_URL}/rest/v1/users`, () => HttpResponse.json([{ email: 'alice@test.local' }])),
    http.get(`${SUPABASE_URL}/rest/v1/newsletter_email_changes`, () => HttpResponse.json([])),
  );
}
