import * as Sentry from '@sentry/react';
import { act, render, waitFor } from '@testing-library/react';
import { Outlet } from 'react-router';
import { RouterProvider } from 'react-router/dom';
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

  it('루트 > 빈 path 중첩 > lazy 구조에서도 라우트 패턴으로 남는다', async () => {
    window.history.replaceState({}, '', '/board/board-1');
    initSentryWithCapturedTransport();
    const router = sentryCreateBrowserRouter([
      {
        path: '/',
        element: <Outlet />,
        children: [
          {
            path: '',
            element: <Outlet />,
            children: [
              { path: 'board/:boardId', lazy: async () => ({ Component: () => <div>board</div> }) },
              { path: 'board/:boardId/post/:postId', lazy: async () => ({ Component: () => <div>post</div> }) },
              { path: '*', element: <div>not found</div> },
            ],
          },
        ],
      },
    ]);
    render(<RouterProvider router={router} />);

    await act(() => router.navigate('/board/board-1/post/post-9'));
    await act(() => router.navigate('/nowhere/at/all'));

    await waitFor(
      () => {
        expect(names('pageload')).toEqual(['/board/:boardId']);
        expect(new Set(names('navigation'))).toEqual(new Set(['/board/:boardId/post/:postId', '/*']));
      },
      { timeout: 12000 },
    );
  }, 15000);
});
