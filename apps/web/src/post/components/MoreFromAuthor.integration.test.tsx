import { render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createContext, useContext } from 'react';
import { createRouterStub, inRouterStub } from '@/test/utils/routerStub';
import { describe, expect, it, vi } from 'vitest';

import { MoreFromAuthor } from './MoreFromAuthor';
import { makePostRow, type PostRow } from '@/test/fixtures/post';
import { blocksHandler } from '@/test/msw/handlers/blocks';
import { authorPostsErrorHandler, authorPostsHandler } from '@/test/msw/handlers/authorPosts';
import { server } from '@/test/msw/server';
import { deferred } from '@/test/utils/deferred';
import { createTestQueryClient, withProviders } from '@/test/utils/withProviders';

/**
 * 글 상세의 '더보기' 섹션. 대상 선정, 접근 제한(공개 글만), 차단, 빈 미리보기, 0개 숨김을
 * 화면 결과로 고정한다. 인증은 사용자 식별만 필요한 하위 경계라 useAuth를 대체한다.
 */

const BLOCKS_URL = `${import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321'}/rest/v1/blocks`;
const AUTHOR_ID = 'author-1';
const VIEWER_ID = 'viewer-1';
const CURRENT_POST_ID = 'current';

let signedInUid: string | undefined = VIEWER_ID;

vi.mock('@/shared/hooks/useAuth', async () => {
  const actual = await vi.importActual<typeof import('@/shared/hooks/useAuth')>(
    '@/shared/hooks/useAuth',
  );
  return {
    ...actual,
    useAuth: () => ({
      currentUser: signedInUid
        ? { uid: signedInUid, email: 'viewer@test.local', displayName: 'Viewer', photoURL: null }
        : null,
      loading: false,
    }),
    AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  };
});

function makeAuthorPost(overrides: Partial<PostRow>): PostRow {
  return makePostRow({ author_id: AUTHOR_ID, ...overrides });
}

function renderSection({ posts, blockedIds = [] }: { posts: PostRow[]; blockedIds?: string[] }) {
  server.use(authorPostsHandler({ posts }), blocksHandler({ blockedIds }));
  return renderMoreFromAuthor();
}

function renderMoreFromAuthor() {
  const { Wrapper } = withProviders();
  return render(
    inRouterStub(
      <Wrapper>
        <MoreFromAuthor authorId={AUTHOR_ID} postId={CURRENT_POST_ID} />
      </Wrapper>,
    ),
  );
}

async function expectSectionHidden() {
  await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  expect(screen.queryByRole('heading', { name: '더보기' })).not.toBeInTheDocument();
}

describe('MoreFromAuthor', () => {
  it('작성자의 다른 글을 최신순으로 보여주고 현재 글은 뺀다', async () => {
    renderSection({
      posts: [
        makeAuthorPost({ id: CURRENT_POST_ID, title: '지금 읽는 글', created_at: '2026-03-04T00:00:00.000Z' }),
        makeAuthorPost({ id: 'old', title: '가장 오래된 글', created_at: '2026-03-01T00:00:00.000Z' }),
        makeAuthorPost({ id: 'new', title: '가장 최근 글', created_at: '2026-03-03T00:00:00.000Z' }),
        makeAuthorPost({ id: 'mid', title: '중간 글', created_at: '2026-03-02T00:00:00.000Z' }),
      ],
    });

    const links = await screen.findAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      expect.stringContaining('가장 최근 글'),
      expect.stringContaining('중간 글'),
      expect.stringContaining('가장 오래된 글'),
    ]);
    expect(screen.queryByText('지금 읽는 글')).not.toBeInTheDocument();
  });

  it('현재 글이 최신이어도 다른 글을 3개 채운다', async () => {
    const olderPosts = ['a', 'b', 'c'].map((id, index) =>
      makeAuthorPost({ id, title: `글 ${id}`, created_at: `2026-03-0${index + 1}T00:00:00.000Z` }),
    );
    renderSection({
      posts: [
        makeAuthorPost({ id: CURRENT_POST_ID, title: '지금 읽는 글', created_at: '2026-04-01T00:00:00.000Z' }),
        ...olderPosts,
      ],
    });

    expect(await screen.findAllByRole('link')).toHaveLength(3);
  });

  it('다른 사람의 글은 섞이지 않는다', async () => {
    renderSection({
      posts: [
        makeAuthorPost({ id: 'mine', title: '작성자의 글' }),
        makePostRow({ id: 'theirs', author_id: 'someone-else', title: '남의 글' }),
      ],
    });

    expect(await screen.findByRole('link', { name: /작성자의 글/ })).toBeInTheDocument();
    expect(screen.queryByText('남의 글')).not.toBeInTheDocument();
  });

  it('다른 보드의 글도 그 보드의 상세로 연결한다', async () => {
    renderSection({
      posts: [makeAuthorPost({ id: 'p9', board_id: 'other-board', title: '다른 보드 글' })],
    });

    const link = await screen.findByRole('link', { name: /다른 보드 글/ });
    expect(link).toHaveAttribute('href', '/board/other-board/post/p9');
  });

  it('비공개 글은 보여주지 않는다', async () => {
    renderSection({
      posts: [
        makeAuthorPost({ id: 'private', title: '비공개 글', visibility: 'private', created_at: '2026-03-05T00:00:00.000Z' }),
        makeAuthorPost({ id: 'public', title: '공개 글', created_at: '2026-03-01T00:00:00.000Z' }),
      ],
    });

    expect(await screen.findByRole('link', { name: /공개 글/ })).toBeInTheDocument();
    expect(screen.queryByText('비공개 글')).not.toBeInTheDocument();
  });

  it('독자가 차단한 목록만 조회하고 나를 차단한 목록은 조회하지 않는다', async () => {
    const projectedColumns: Array<string | null> = [];
    server.use(
      authorPostsHandler({ posts: [makeAuthorPost({ id: 'a', title: '아무 글' })] }),
      http.get(BLOCKS_URL, ({ request }) => {
        projectedColumns.push(new URL(request.url).searchParams.get('select'));
        return HttpResponse.json([]);
      }),
    );
    renderMoreFromAuthor();

    await screen.findByRole('link', { name: /아무 글/ });
    expect(projectedColumns).toEqual(['blocked_id']);
  });

  it('내가 차단한 작성자라면 섹션을 숨긴다', async () => {
    renderSection({
      posts: [makeAuthorPost({ id: 'a', title: '내가 차단한 작성자의 글' })],
      blockedIds: [AUTHOR_ID],
    });

    await expectSectionHidden();
    expect(screen.queryByText('내가 차단한 작성자의 글')).not.toBeInTheDocument();
  });

  it('섹션을 다시 열었을 때 그사이 차단한 작성자의 글은 이전 캐시로 보이지 않는다', async () => {
    const queryClient = createTestQueryClient();
    const posts = [makeAuthorPost({ id: 'a', title: '그사이 차단한 작성자의 글' })];
    const mountSection = () => {
      const { Wrapper } = withProviders({ queryClient });
      return render(
        inRouterStub(
          <Wrapper>
            <MoreFromAuthor authorId={AUTHOR_ID} postId={CURRENT_POST_ID} />
          </Wrapper>,
        ),
      );
    };
    server.use(authorPostsHandler({ posts }), blocksHandler());
    const firstVisit = mountSection();
    expect(await screen.findByRole('link', { name: /그사이 차단한 작성자의 글/ })).toBeInTheDocument();
    firstVisit.unmount();
    await new Promise((resolve) => setTimeout(resolve, 0));

    server.use(blocksHandler({ blockedIds: [AUTHOR_ID] }));
    mountSection();

    await expectSectionHidden();
    expect(screen.queryByText('그사이 차단한 작성자의 글')).not.toBeInTheDocument();
  });

  it('독자가 바뀌면 이전 독자가 받은 글 목록을 캐시로 재사용하지 않는다', async () => {
    const queryClient = createTestQueryClient();
    const mountSection = () => {
      const { Wrapper } = withProviders({ queryClient });
      return render(
        inRouterStub(
          <Wrapper>
            <MoreFromAuthor authorId={AUTHOR_ID} postId={CURRENT_POST_ID} />
          </Wrapper>,
        ),
      );
    };
    server.use(
      authorPostsHandler({ posts: [makeAuthorPost({ id: 'x', title: '첫 독자에게 보인 글' })] }),
      blocksHandler(),
    );
    const firstReader = mountSection();
    expect(await screen.findByRole('link', { name: /첫 독자에게 보인 글/ })).toBeInTheDocument();
    firstReader.unmount();

    server.use(authorPostsHandler({ posts: [makeAuthorPost({ id: 'y', title: '다른 독자에게 보인 글' })] }));
    signedInUid = 'viewer-2';
    try {
      mountSection();

      expect(await screen.findByRole('link', { name: /다른 독자에게 보인 글/ })).toBeInTheDocument();
      expect(screen.queryByText('첫 독자에게 보인 글')).not.toBeInTheDocument();
    } finally {
      signedInUid = VIEWER_ID;
    }
  });

  it('같은 화면에서 다른 작성자의 글로 넘어가면 이전 작성자의 카드가 남지 않는다', async () => {
    const OTHER_AUTHOR_ID = 'author-2';
    server.use(
      authorPostsHandler({
        posts: [
          makeAuthorPost({ id: 'a1', title: '첫 작성자의 다른 글' }),
          makePostRow({ id: 'b1', author_id: OTHER_AUTHOR_ID, title: '두 번째 작성자의 다른 글' }),
        ],
      }),
      blocksHandler(),
    );
    const { Wrapper } = withProviders();
    const AuthorContext = createContext(AUTHOR_ID);
    const Stub = createRouterStub([
      {
        path: '*',
        Component: () => (
          <Wrapper>
            <MoreFromAuthor authorId={useContext(AuthorContext)} postId={CURRENT_POST_ID} />
          </Wrapper>
        ),
      },
    ]);
    const renderFor = (authorId: string) => (
      <AuthorContext.Provider value={authorId}>
        <Stub />
      </AuthorContext.Provider>
    );
    const { rerender } = render(renderFor(AUTHOR_ID));
    expect(await screen.findByRole('link', { name: /첫 작성자의 다른 글/ })).toBeInTheDocument();

    rerender(renderFor(OTHER_AUTHOR_ID));

    expect(await screen.findByRole('link', { name: /두 번째 작성자의 다른 글/ })).toBeInTheDocument();
    expect(screen.queryByText('첫 작성자의 다른 글')).not.toBeInTheDocument();
  });

  it('독자가 아직 확인되지 않았다면 차단 확인 없이 글을 보여주지 않는다', async () => {
    signedInUid = undefined;
    try {
      const requests: URL[] = [];
      server.use(
        authorPostsHandler({
          posts: [makeAuthorPost({ id: 'a', title: '독자 확인 전의 글' })],
          onRequest: (url) => requests.push(url),
        }),
        blocksHandler(),
      );
      renderMoreFromAuthor();

      await expectSectionHidden();
      expect(screen.queryByText('독자 확인 전의 글')).not.toBeInTheDocument();
      expect(requests).toHaveLength(0);
    } finally {
      signedInUid = VIEWER_ID;
    }
  });

  it('차단 목록을 불러오지 못하면 섹션을 숨긴다', async () => {
    server.use(
      authorPostsHandler({ posts: [makeAuthorPost({ id: 'a', title: '확인 못 한 작성자의 글' })] }),
      http.get(BLOCKS_URL, () => HttpResponse.json({ message: 'boom' }, { status: 500 })),
    );
    renderMoreFromAuthor();

    await expectSectionHidden();
    expect(screen.queryByText('확인 못 한 작성자의 글')).not.toBeInTheDocument();
  });

  it('차단 목록이 도착하기 전에는 글을 먼저 보여주지 않는다', async () => {
    const blocksResponse = deferred<void>();
    server.use(
      authorPostsHandler({ posts: [makeAuthorPost({ id: 'a', title: '차단 확인 전의 글' })] }),
      http.get(BLOCKS_URL, async () => {
        await blocksResponse.promise;
        return HttpResponse.json([{ blocked_id: AUTHOR_ID }]);
      }),
    );
    renderMoreFromAuthor();

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByText('차단 확인 전의 글')).not.toBeInTheDocument();

    blocksResponse.resolve();
    await expectSectionHidden();
  });

  it('작성자 본인이 봐도 똑같이 보여준다', async () => {
    signedInUid = AUTHOR_ID;
    try {
      renderSection({ posts: [makeAuthorPost({ id: 'a', title: '내 다른 글' })] });

      expect(await screen.findByRole('link', { name: /내 다른 글/ })).toBeInTheDocument();
    } finally {
      signedInUid = VIEWER_ID;
    }
  });

  it('글이 1개뿐이면 그 1개만 보여준다', async () => {
    renderSection({ posts: [makeAuthorPost({ id: 'a', title: '유일한 다른 글' })] });

    expect(await screen.findAllByRole('link')).toHaveLength(1);
  });

  it('제목이 빈 글은 건너뛰고 제목 있는 최근 글로 3개를 채운다', async () => {
    renderSection({
      posts: [
        makeAuthorPost({ id: 'blank', title: '', created_at: '2026-03-09T00:00:00.000Z' }),
        makeAuthorPost({ id: 'spaces', title: '   ', created_at: '2026-03-08T00:00:00.000Z' }),
        makeAuthorPost({ id: 'tab', title: '\t', created_at: '2026-03-07T12:00:00.000Z' }),
        makeAuthorPost({ id: 'n1', title: '제목 있는 글 하나', created_at: '2026-03-07T00:00:00.000Z' }),
        makeAuthorPost({ id: 'n2', title: '제목 있는 글 둘', created_at: '2026-03-06T00:00:00.000Z' }),
        makeAuthorPost({ id: 'n3', title: '제목 있는 글 셋', created_at: '2026-03-05T00:00:00.000Z' }),
        makeAuthorPost({ id: 'n4', title: '제목 있는 글 넷', created_at: '2026-03-04T00:00:00.000Z' }),
      ],
    });

    const links = await screen.findAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/board/b1/post/n1',
      '/board/b1/post/n2',
      '/board/b1/post/n3',
    ]);
  });

  it('제목 있는 글이 하나도 없으면 섹션 전체를 숨긴다', async () => {
    renderSection({
      posts: [
        makeAuthorPost({ id: 'blank', title: '' }),
        makeAuthorPost({ id: 'spaces', title: '  ' }),
      ],
    });

    await expectSectionHidden();
  });

  it('다른 글이 하나도 없으면 섹션 전체를 숨긴다', async () => {
    renderSection({ posts: [makeAuthorPost({ id: CURRENT_POST_ID, title: '지금 읽는 글' })] });

    await expectSectionHidden();
  });

  it('불러오지 못하면 섹션을 숨긴다', async () => {
    server.use(authorPostsErrorHandler(), blocksHandler());
    renderMoreFromAuthor();

    await expectSectionHidden();
  });

  describe('발췌문', () => {
    it('미리보기가 있으면 제목과 함께 보여준다', async () => {
      renderSection({
        posts: [makeAuthorPost({ id: 'a', title: '발췌 있는 글', content_preview: '<p>첫 문단 내용</p>' })],
      });

      const link = await screen.findByRole('link', { name: /발췌 있는 글/ });
      expect(link).toHaveTextContent(/첫 문단 내용/);
    });

    it('링크 이름은 제목만이고 발췌문은 설명으로 따로 읽힌다', async () => {
      renderSection({
        posts: [makeAuthorPost({ id: 'a', title: '이름은 제목뿐', content_preview: '<p>설명으로 읽힐 발췌문</p>' })],
      });

      const link = await screen.findByRole('link', { name: '이름은 제목뿐' });
      expect(link).toHaveAccessibleDescription('설명으로 읽힐 발췌문');
    });

    it('미리보기가 비면 제목만 보여주고 본문으로 대체하지 않는다', async () => {
      const requests: URL[] = [];
      server.use(
        authorPostsHandler({
          posts: [makeAuthorPost({ id: 'a', title: '제목만 있는 글', content_preview: '' })],
          onRequest: (url) => requests.push(url),
        }),
        blocksHandler(),
      );
      renderMoreFromAuthor();

      const link = await screen.findByRole('link', { name: '제목만 있는 글' });
      expect(link).toHaveTextContent(/^제목만 있는 글$/);
      expect(requests.every((url) => !/\bcontent\b/.test(url.searchParams.get('select') ?? ''))).toBe(true);
    });
  });

  it('불러오는 동안 스켈레톤을 보여준다', async () => {
    server.use(authorPostsHandler({ posts: [makeAuthorPost({ id: 'a', title: '글' })] }), blocksHandler());
    renderMoreFromAuthor();

    expect(screen.getByRole('status', { name: /더보기/ })).toBeInTheDocument();
    await screen.findByRole('link', { name: /글/ });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
