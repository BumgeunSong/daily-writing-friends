import { StrictMode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { initAnalytics } from '@/shared/lib/analytics';
import { fakeEnv, fakePosthog } from '@/test/doubles';
import { withProviders } from '@/test/utils/withProviders';
import PreviewBoardPage from './PreviewBoardPage';

fakeEnv({
  PROD: true,
  VITE_POSTHOG_KEY: 'phc_test_key',
  VITE_POSTHOG_HOST: 'https://eu.i.posthog.com',
});
const posthog = fakePosthog();

beforeEach(async () => {
  await initAnalytics();
});

function renderPreview(entry: string) {
  const { Wrapper } = withProviders();
  const buildTree = () => (
    <StrictMode>
      <MemoryRouter initialEntries={[entry]}>
        <Wrapper>
          <Routes>
            <Route path='/preview' element={<PreviewBoardPage />} />
            <Route path='/join' element={<div>join-sentinel</div>} />
          </Routes>
        </Wrapper>
      </MemoryRouter>
    </StrictMode>
  );
  const rendered = render(buildTree());
  return { ...rendered, rerenderSameTree: () => rendered.rerender(buildTree()) };
}

describe('미리보기 신청 퍼널 이벤트', () => {
  it('/preview에 들어오면 StrictMode와 재렌더링에서도 join_viewed를 한 번만 보낸다', async () => {
    const { rerenderSameTree } = renderPreview('/preview?utm_source=newsletter&utm_medium=email');

    await waitFor(() => {
      expect(posthog.sentEvents).toHaveLength(1);
    });

    rerenderSameTree();

    expect(posthog.sentEvents).toEqual([
      {
        event: 'join_viewed',
        properties: {
          source: 'preview',
          is_logged_in: false,
          utm_source: 'newsletter',
          utm_medium: 'email',
        },
      },
    ]);
  });

  it('참여 CTA를 누르면 join_cta_clicked를 한 번 보내고 /join으로 이동한다', async () => {
    const user = userEvent.setup({ delay: null });
    renderPreview('/preview');

    await waitFor(() => {
      expect(posthog.sentEvents).toHaveLength(1);
    });

    const ctaButtons = screen.getAllByRole('button', { name: /다음 기수에 참여하기/ });
    await user.click(ctaButtons[0]);

    expect(await screen.findByText('join-sentinel')).toBeInTheDocument();
    expect(posthog.sentEvents).toEqual([
      {
        event: 'join_viewed',
        properties: { source: 'preview', is_logged_in: false },
      },
      {
        event: 'join_cta_clicked',
        properties: { cta: 'preview_join', is_logged_in: false },
      },
    ]);
  });
});
