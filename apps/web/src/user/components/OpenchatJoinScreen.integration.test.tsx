import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import OpenchatPage from './OpenchatPage';
import { OpenchatMenuRow } from './OpenchatMenuRow';
import { kakaoOpenchatErrorHandler, kakaoOpenchatHandler } from '@/test/msw/handlers/kakaoOpenchat';
import { server } from '@/test/msw/server';
import { withProviders } from '@/test/utils/withProviders';

/**
 * Seam under test: 오픈채팅 값 유무·조회 실패에 따라 화면이 어떤 CTA와 안내를 보이는지.
 * 조회는 HTTP 층(MSW)에서 흉내 내 훅의 실제 fetch·매핑 경로를 지난다.
 */

const FAKE_ROW = { link: 'https://open.kakao.com/o/example', join_code: 'testcode' };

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

vi.mock('@/user/hooks/useUserNickname', () => ({
  useUserNickname: () => ({ nickname: '앨리스', isLoading: false, error: null }),
}));

function renderWithRouter(ui: React.ReactElement) {
  const { Wrapper } = withProviders();
  return render(
    <MemoryRouter>
      <Wrapper>{ui}</Wrapper>
    </MemoryRouter>,
  );
}

describe('OpenchatPage', () => {
  it('값이 있으면 이동 링크(primary)와 게시판 가기(secondary)를 함께 보인다', async () => {
    server.use(kakaoOpenchatHandler(FAKE_ROW));
    renderWithRouter(<OpenchatPage />);

    const link = await screen.findByRole('link', { name: /카카오톡 오픈채팅방 이동하기/ });
    expect(link).toHaveAttribute('href', FAKE_ROW.link);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveTextContent('새 창에서 열림');
    expect(screen.getByText('testcode')).toBeInTheDocument();
    expect(screen.getByText('앨리스')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '게시판 가기' })).toBeInTheDocument();
  });

  it('값이 비어 있으면 준비 중 안내와 게시판 가기만 보인다', async () => {
    server.use(kakaoOpenchatHandler({ link: null, join_code: null }));
    renderWithRouter(<OpenchatPage />);

    expect(await screen.findByText(/준비 중이에요/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /카카오톡 오픈채팅방 이동하기/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '게시판 가기' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
  });

  it('조회에 실패하면 준비 중이 아니라 오류 안내와 다시 시도를 보인다', async () => {
    server.use(kakaoOpenchatErrorHandler());
    renderWithRouter(<OpenchatPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('불러오지 못했어요');
    expect(screen.queryByText(/준비 중이에요/)).not.toBeInTheDocument();

    server.use(kakaoOpenchatHandler(FAKE_ROW));
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByRole('link', { name: /카카오톡 오픈채팅방 이동하기/ })).toBeInTheDocument();
  });
});

describe('OpenchatMenuRow', () => {
  it('값이 없으면 준비 중 뱃지가 달린 비활성 행이다', async () => {
    server.use(kakaoOpenchatHandler({ link: null, join_code: null }));
    renderWithRouter(<OpenchatMenuRow />);

    const row = await screen.findByRole('button', { name: /카카오톡 오픈채팅 참여하기/ });
    expect(row).toBeDisabled();
    expect(row).toHaveTextContent('준비 중');
  });

  it('값이 있으면 활성 행이다', async () => {
    server.use(kakaoOpenchatHandler(FAKE_ROW));
    renderWithRouter(<OpenchatMenuRow />);

    const row = await screen.findByRole('button', { name: /카카오톡 오픈채팅 참여하기/ });
    expect(row).toBeEnabled();
    expect(row).not.toHaveTextContent('준비 중');
  });

  it('조회에 실패하면 준비 중이 아니라 다시 시도를 안내한다', async () => {
    server.use(kakaoOpenchatErrorHandler());
    renderWithRouter(<OpenchatMenuRow />);

    const row = await screen.findByRole('button', { name: /카카오톡 오픈채팅 참여하기/ });
    expect(row).toBeEnabled();
    expect(row).toHaveTextContent('다시 시도');
    expect(row).not.toHaveTextContent('준비 중');
  });
});
