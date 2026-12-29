import * as Sentry from '@sentry/react';
import { act, render, waitFor } from '@testing-library/react';
import { RouterProvider } from 'react-router';
// eslint-disable-next-line no-restricted-syntax -- 이 테스트는 setupTest의 전역 Sentry mock 대신 실제 SDK가 만드는 트랜잭션을 검증한다
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRouterTracingIntegration, sentryCreateBrowserRouter } from '@/sentry';

// eslint-disable-next-line no-restricted-syntax -- 전역 Sentry mock을 실제 SDK로 되돌린다
vi.mock('@sentry/react', async (importOriginal) => await importOriginal());

interface TransactionEvent {
  transaction?: string;
  contexts?: { trace?: { op?: string } };
}

const sentTransactions: TransactionEvent[] = [];

function initSentryWithCapturedTransport() {
  Sentry.init({
    dsn: 'https://public@sentry.invalid/1',
    tracesSampleRate: 1,
    integrations: [createRouterTracingIntegration()],
    transport: () => ({
      send: async (envelope) => {
        const [, items] = envelope;
        for (const [header, payload] of items) {
          if (header.type === 'transaction') sentTransactions.push(payload as TransactionEvent);
        }
        return {};
      },
      flush: async () => true,
    }),
  });
}

const names = (op: string) =>
  sentTransactions.filter((t) => t.contexts?.trace?.op === op).map((t) => t.transaction);

describe('Sentry 라우터 트랜잭션 이름', () => {
  afterEach(async () => {
    await Sentry.close();
    sentTransactions.length = 0;
    window.history.replaceState({}, '', '/');
  });

  it('페이지로드와 내비게이션 트랜잭션 이름이 URL 값이 아닌 라우트 패턴으로 남는다', async () => {
    window.history.replaceState({}, '', '/board/board-1');
    initSentryWithCapturedTransport();
    const router = sentryCreateBrowserRouter([
      { path: '/board/:boardId', element: <div>board</div> },
      { path: '/posts/:postId', element: <div>post</div> },
    ]);
    render(<RouterProvider router={router} />);

    await act(() => router.navigate('/posts/post-9'));

    await waitFor(
      () => {
        expect(names('pageload')).toEqual(['/board/:boardId']);
        expect(names('navigation')).toEqual(['/posts/:postId']);
      },
      { timeout: 12000 },
    );
  }, 15000);
});
