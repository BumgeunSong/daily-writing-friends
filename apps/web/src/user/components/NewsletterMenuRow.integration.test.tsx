import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { NewsletterMenuRow } from './NewsletterMenuRow';
import { Toaster } from '@/shared/ui/sonner';
import { server } from '@/test/msw/server';
import { withProviders } from '@/test/utils/withProviders';

/**
 * Seam under test: 설정의 뉴스레터 행이 조회와 토글(RPC) 실패를 어떻게 알리는지.
 * 사용자가 고칠 수 없는 실패는 한 문구로, 구독 상태 판정(no_email)은 구체적인 안내로 보인다.
 */

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';
const DEFECT_MESSAGE = '잠시 문제가 생겼어요. 다시 시도해주세요. 그래도 문제가 계속되면 주인장에게 알려주세요';
const FIRST_PAINT = { timeout: 8000 };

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

function seedReads() {
  server.use(
    http.get(`${SUPABASE_URL}/rest/v1/newsletter_subscriptions`, () => HttpResponse.json([{ status: 'subscribed' }])),
    http.get(`${SUPABASE_URL}/rest/v1/users`, () => HttpResponse.json([{ email: 'alice@test.local' }])),
  );
}

function renderRow() {
  const { Wrapper } = withProviders();
  return render(
    <MemoryRouter>
      <Wrapper>
        <NewsletterMenuRow />
        <Toaster />
      </Wrapper>
    </MemoryRouter>,
  );
}

describe('NewsletterMenuRow', () => {
  it('상태 조회가 실패하면 정해진 문구와 다시 시도를 보인다', async () => {
    server.use(
      http.get(`${SUPABASE_URL}/rest/v1/newsletter_subscriptions`, () => HttpResponse.json({ message: 'boom' }, { status: 500 })),
      http.get(`${SUPABASE_URL}/rest/v1/users`, () => HttpResponse.json([{ email: 'alice@test.local' }])),
    );
    renderRow();

    expect(await screen.findByText(DEFECT_MESSAGE, undefined, FIRST_PAINT)).toBeInTheDocument();
    expect(screen.getByText('다시 시도')).toBeInTheDocument();
  });

  it('토글 저장이 서버 오류로 실패하면 정해진 문구를 토스트로 보인다', async () => {
    seedReads();
    server.use(
      http.post(`${SUPABASE_URL}/rest/v1/rpc/set_my_newsletter_subscription`, () =>
        HttpResponse.json({ message: 'boom' }, { status: 500 }),
      ),
    );
    renderRow();
    const user = userEvent.setup({ delay: null });

    await user.click(await screen.findByRole('switch', { name: '매글프 뉴스레터 구독하기' }, FIRST_PAINT));

    expect(await screen.findByText(DEFECT_MESSAGE, undefined, FIRST_PAINT)).toBeInTheDocument();
  });

  it('받을 이메일이 없다는 판정은 정해진 문구가 아니라 구체적인 안내로 보인다', async () => {
    seedReads();
    server.use(
      http.post(`${SUPABASE_URL}/rest/v1/rpc/set_my_newsletter_subscription`, () => HttpResponse.json('no_email')),
    );
    renderRow();
    const user = userEvent.setup({ delay: null });

    await user.click(await screen.findByRole('switch', { name: '매글프 뉴스레터 구독하기' }, FIRST_PAINT));

    expect(await screen.findByText('받을 이메일이 없어요. 이메일을 먼저 등록해 주세요', undefined, FIRST_PAINT)).toBeInTheDocument();
    expect(screen.queryByText(DEFECT_MESSAGE)).not.toBeInTheDocument();
  });
});
