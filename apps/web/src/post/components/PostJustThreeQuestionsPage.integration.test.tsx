import type { QueryClient } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PostJustThreeQuestionsPage from './PostJustThreeQuestionsPage';
import { fakeClock } from '@/test/doubles';
import { server } from '@/test/msw/server';
import { createPostErrorHandler, createPostHandler } from '@/test/msw/handlers/posts';
import {
  answerPersonalizedQuestionsHandler,
  justThreeQuestionsErrorHandler,
  justThreeQuestionsHandler,
  justThreeQuestionsPendingHandler,
  personalizedQuestionsErrorHandler,
  personalizedQuestionsHandler,
} from '@/test/msw/handlers/justThreeQuestions';
import { createTestQueryClient, withProviders } from '@/test/utils/withProviders';

/**
 * Seam under test: the 3-question session loop (question → answer → next)
 * and the createPost round-trip on the 3rd answer. Randomness and
 * cache-invalidation side effects are stubbed so the test stays deterministic
 * and focused on this page's own contract, not on the question pool's
 * content or postCacheUtils' internals. The question pool fetch
 * (`GET /rest/v1/just_three_questions`) is mocked at the HTTP layer via MSW,
 * not the `useJustThreeQuestions` hook, so the test exercises the real
 * query/fetch/mapping path instead of coupling to the hook's implementation.
 */

const SIGNED_IN_USER = { uid: 'alice', email: 'alice@test.local', displayName: 'Alice', photoURL: null };
const PERSONALIZED_QUESTION_TEXT = '그날 산책길에서 어떤 기분이었어요?';
const TEST_QUESTIONS = ['질문1', '질문2', '질문3', '질문4', '질문5'];

const authState = vi.hoisted(() => ({
  user: { uid: 'alice', email: 'alice@test.local', displayName: 'Alice', photoURL: null } as {
    uid: string;
    email: string;
    displayName: string;
    photoURL: null;
  } | null,
}));

vi.mock('@/shared/hooks/useAuth', async () => {
  const actual = await vi.importActual<typeof import('@/shared/hooks/useAuth')>(
    '@/shared/hooks/useAuth',
  );
  return {
    ...actual,
    useAuth: () => ({ currentUser: authState.user, loading: false }),
    AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  };
});

vi.mock('@/user/hooks/useUserNickname', () => ({
  useUserNickname: () => ({ nickname: '앨리스', isLoading: false, error: null }),
}));

const invalidatePostCaches = vi.fn();
const optimisticallyUpdatePostingStreak = vi.fn();
vi.mock('@/post/utils/postCacheUtils', () => ({
  invalidatePostCaches: (...args: unknown[]) => invalidatePostCaches(...args),
  optimisticallyUpdatePostingStreak: (...args: unknown[]) => optimisticallyUpdatePostingStreak(...args),
}));

const toastError = vi.fn();
vi.mock('sonner', () => ({ toast: { error: (...args: unknown[]) => toastError(...args), success: vi.fn() } }));

const captureException = vi.fn();
vi.mock('@sentry/react', async () => {
  const actual = await vi.importActual<typeof import('@sentry/react')>('@sentry/react');
  return { ...actual, captureException: (...args: unknown[]) => captureException(...args) };
});

function renderPage(queryClient?: QueryClient) {
  const { Wrapper } = withProviders({ queryClient });
  return render(
    <MemoryRouter initialEntries={['/create/board-1/just-three-questions']}>
      <Wrapper>
        <Routes>
          <Route path="/create/:boardId/just-three-questions" element={<PostJustThreeQuestionsPage />} />
          <Route path="/board/:boardId/post/:postId" element={<div>게시글 상세</div>} />
        </Routes>
      </Wrapper>
    </MemoryRouter>,
  );
}

/** 줄이 쌓이므로 수정 가능한 textbox는 항상 마지막 하나다. */
async function findEditableTextbox() {
  const textboxes = await screen.findAllByRole('textbox');
  return textboxes[textboxes.length - 1];
}

async function answerAndAdvance(user: ReturnType<typeof userEvent.setup>, text: string) {
  const textarea = await findEditableTextbox();
  await user.clear(textarea);
  await user.type(textarea, text);
  await user.click(screen.getByRole('button', { name: /제출|다음줄/ }));
}

describe('PostJustThreeQuestionsPage — 3줄쓰기 세션 흐름', () => {
  beforeEach(() => {
    // pickRandomQuestion always selects index 0 of the remaining pool, so the
    // question sequence is deterministic: 질문1 → 질문2 → 질문3 → 질문4 → 질문5.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    server.use(
      justThreeQuestionsHandler({ questions: TEST_QUESTIONS }),
      personalizedQuestionsHandler({ questions: [] }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    invalidatePostCaches.mockClear();
    optimisticallyUpdatePostingStreak.mockClear();
  });

  it('shows a loading spinner while the question pool is being fetched', () => {
    server.use(justThreeQuestionsPendingHandler());
    renderPage();

    expect(screen.queryByText('질문1')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('shows an error state when the question pool fails to load', async () => {
    server.use(justThreeQuestionsErrorHandler());
    renderPage();

    expect(await screen.findByText(/질문을 불러오지 못했어요/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('shows only the first question, then reveals the next one below after "다음줄"', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('질문1')).toBeInTheDocument();
    expect(screen.queryByText('질문2')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다음줄' })).toBeDisabled();

    await answerAndAdvance(user, '답변1');

    expect(screen.getByText('질문1')).toBeInTheDocument();
    expect(screen.getByText('질문2')).toBeInTheDocument();
    expect(screen.queryByText('질문3')).not.toBeInTheDocument();
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
  });

  it('locks earlier lines after "다음줄" so only the newest line can be edited', async () => {
    const user = userEvent.setup();
    renderPage();

    await findEditableTextbox();
    await answerAndAdvance(user, '답변1');
    await answerAndAdvance(user, '답변2');

    const [first, second, third] = screen.getAllByRole('textbox');
    expect(first).toBeDisabled();
    expect(first).toHaveValue('답변1');
    expect(second).toBeDisabled();
    expect(second).toHaveValue('답변2');
    expect(third).toBeEnabled();
  });

  it('keeps a per-line character counter, including locked lines', async () => {
    const user = userEvent.setup();
    renderPage();

    await answerAndAdvance(user, '세글자');
    const textarea = await findEditableTextbox();
    await user.type(textarea, '두글');

    expect(screen.getByText('3/30')).toBeInTheDocument();
    expect(screen.getByText('2/30')).toBeInTheDocument();
  });

  it('labels the button "다음줄" on lines 1-2 and "제출" on line 3', async () => {
    const user = userEvent.setup();
    renderPage();

    await findEditableTextbox();
    expect(screen.getByRole('button', { name: '다음줄' })).toBeInTheDocument();
    await answerAndAdvance(user, '답변1');
    expect(screen.getByRole('button', { name: '다음줄' })).toBeInTheDocument();
    await answerAndAdvance(user, '답변2');

    expect(screen.getByRole('button', { name: '제출' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다음줄' })).not.toBeInTheDocument();
  });

  it('swaps only the current line\'s question on "다른 질문", keeping locked lines and a typed answer', async () => {
    const user = userEvent.setup();
    renderPage();

    await answerAndAdvance(user, '답변1');
    const textarea = await findEditableTextbox();
    await user.type(textarea, '쓰던 답');
    await user.click(screen.getByRole('button', { name: '다른 질문' }));

    expect(screen.getByText('질문1')).toBeInTheDocument();
    expect(screen.queryByText('질문2')).not.toBeInTheDocument();
    expect(screen.getByText('질문3')).toBeInTheDocument();
    const textboxes = screen.getAllByRole('textbox');
    expect(textboxes).toHaveLength(2);
    expect(textboxes[0]).toHaveValue('답변1');
    expect(textboxes[1]).toHaveValue('쓰던 답');
  });

  it('does not show a swapped-out question again and disables swap once too few questions remain to finish the session', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('질문1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '다른 질문' }));
    expect(screen.getByText('질문2')).toBeInTheDocument();
    expect(screen.queryByText('질문1')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '다른 질문' }));
    expect(screen.getByText('질문3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다른 질문' })).toBeDisabled();
  });

  it('truncates input beyond 30 non-whitespace characters and keeps the counter in sync', async () => {
    const user = userEvent.setup();
    renderPage();

    const textarea = await findEditableTextbox();
    await user.type(textarea, 'a'.repeat(35));

    expect(textarea).toHaveValue('a'.repeat(30));
    expect(screen.getByText('30/30')).toBeInTheDocument();
  });

  it('disables submit while the answer is blank', async () => {
    renderPage();

    expect(await screen.findByRole('button', { name: '다음줄' })).toBeDisabled();
  });

  it('disables submit when the answer is only "<", ">" and whitespace, since formatting strips them to blank', async () => {
    const user = userEvent.setup();
    renderPage();

    const textarea = await findEditableTextbox();
    await user.type(textarea, '<< >>');

    expect(screen.getByRole('button', { name: '다음줄' })).toBeDisabled();
  });

  it('submits createPost exactly once on rapid double-click of the final "제출" button', async () => {
    const user = userEvent.setup();
    const onInsert = vi.fn();
    server.use(createPostHandler({ onInsert }));
    renderPage();

    await answerAndAdvance(user, '답변1');
    await answerAndAdvance(user, '답변2');

    const textarea = await findEditableTextbox();
    await user.type(textarea, '답변3');
    const completeButton = screen.getByRole('button', { name: '제출' });
    await Promise.all([user.click(completeButton), user.click(completeButton)]);

    await screen.findByText('게시글 상세');
    expect(onInsert).toHaveBeenCalledTimes(1);
  });

  it('does not call createPost twice when "제출" is clicked twice before React re-renders', async () => {
    const user = userEvent.setup();
    const onInsert = vi.fn();
    server.use(createPostHandler({ onInsert }));
    renderPage();

    await answerAndAdvance(user, '답변1');
    await answerAndAdvance(user, '답변2');
    await user.type(await findEditableTextbox(), '답변3');
    const submit = screen.getByRole('button', { name: '제출' });
    act(() => {
      submit.click();
      submit.click();
    });

    await screen.findByText('게시글 상세');
    expect(onInsert).toHaveBeenCalledTimes(1);
  });

  it('completes the session with correct content/title/visibility and side effects, then navigates to the post', async () => {
    const user = userEvent.setup();
    const onInsert = vi.fn();
    server.use(createPostHandler({ onInsert }));
    renderPage();

    await answerAndAdvance(user, '답변1');
    await answerAndAdvance(user, '답변2');
    await answerAndAdvance(user, '답변3');

    await screen.findByText('게시글 상세');

    expect(onInsert).toHaveBeenCalledTimes(1);
    const insertedBody = onInsert.mock.calls[0][0];
    expect(insertedBody.title).toBe('앨리스님의 3줄 쓰기');
    expect(insertedBody.visibility).toBe('board');
    expect(insertedBody.content).toBe(
      '<blockquote><p>질문1</p></blockquote><p>답변1</p>' +
        '<blockquote><p>질문2</p></blockquote><p>답변2</p>' +
        '<blockquote><p>질문3</p></blockquote><p>답변3</p>',
    );

    expect(invalidatePostCaches).toHaveBeenCalledWith('board-1', SIGNED_IN_USER.uid);
    expect(optimisticallyUpdatePostingStreak).toHaveBeenCalledWith(SIGNED_IN_USER.uid);
  });

  it('shows an error toast and keeps the last answer when createPost fails', async () => {
    const user = userEvent.setup();
    server.use(createPostErrorHandler());
    renderPage();

    await answerAndAdvance(user, '답변1');
    await answerAndAdvance(user, '답변2');

    const textarea = await findEditableTextbox();
    await user.type(textarea, '답변3');
    await user.click(screen.getByRole('button', { name: '제출' }));

    await waitFor(() => {
      expect(toastError).toHaveBeenCalled();
    });
    expect(screen.queryByText('게시글 상세')).not.toBeInTheDocument();
    expect(screen.getByText('질문3')).toBeInTheDocument();
    expect(textarea).toHaveValue('답변3');
  });
});

describe('최근 글에서 파생된 개인화 질문이 있는 유저가 3줄쓰기를 시작할 때', () => {
  afterEach(() => {
    authState.user = SIGNED_IN_USER;
    vi.restoreAllMocks();
    captureException.mockClear();
  });

  it('개인화 질문이 공통 질문과 같은 풀에서 뽑혀 노출된다', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    server.use(
      justThreeQuestionsHandler({ questions: ['질문1', '질문2', '질문3'] }),
      personalizedQuestionsHandler({ questions: [{ id: 'pq-1', question: '그날 산책길에서 어떤 기분이었어요?' }] }),
    );
    renderPage();

    expect(await screen.findByText(/산책길에서 어떤 기분/)).toBeInTheDocument();
  });

  it('공통 질문이 2개뿐이어도 개인화 질문을 더해 3개가 되면 세션을 시작한다', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    server.use(
      justThreeQuestionsHandler({ questions: ['질문1', '질문2'] }),
      personalizedQuestionsHandler({ questions: [{ id: 'pq-1', question: '개인화 질문입니다' }] }),
    );
    renderPage();

    expect(await screen.findByRole('textbox')).toBeInTheDocument();
    expect(screen.queryByText(/질문을 불러오지 못했어요/)).not.toBeInTheDocument();
  });

  it('이미 답한 개인화 질문은 다시 노출되지 않는다', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    server.use(
      justThreeQuestionsHandler({ questions: ['질문1', '질문2', '질문3'] }),
      personalizedQuestionsHandler({
        questions: [{ id: 'pq-1', question: '이미 답한 질문입니다', answeredAt: '2026-10-17T00:00:00Z' }],
      }),
    );
    renderPage();

    expect(await screen.findByText('질문3')).toBeInTheDocument();
    expect(screen.queryByText(/이미 답한 질문/)).not.toBeInTheDocument();
  });

  it('개인화 질문을 불러오지 못하면 공통 질문만으로 세션을 시작한다', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    server.use(
      justThreeQuestionsHandler({ questions: ['질문1', '질문2', '질문3'] }),
      personalizedQuestionsErrorHandler(),
    );
    renderPage();

    expect(await screen.findByText('질문1')).toBeInTheDocument();
    expect(screen.queryByText(/질문을 불러오지 못했어요/)).not.toBeInTheDocument();
    expect(captureException).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ tags: { feature: 'personalized-questions', op: 'read' } }),
    );
  });

  it('공통 질문 1개와 개인화 질문 1개로는 3개를 채우지 못해 시작하지 못한다', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    server.use(
      justThreeQuestionsHandler({ questions: ['질문1'] }),
      personalizedQuestionsHandler({ questions: [{ id: 'pq-1', question: '개인화 질문입니다' }] }),
    );
    renderPage();

    expect(await screen.findByText(/질문을 불러오지 못했어요/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('로그인 정보가 없으면 개인화 질문을 조회하지 않고 공통 질문으로 시작한다', async () => {
    authState.user = null;
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const onRequest = vi.fn();
    server.use(
      justThreeQuestionsHandler({ questions: ['질문1', '질문2', '질문3'] }),
      personalizedQuestionsHandler({ questions: [{ id: 'pq-1', question: '개인화 질문입니다' }], onRequest }),
    );
    renderPage();

    expect(await screen.findByText('질문1')).toBeInTheDocument();
    expect(onRequest).not.toHaveBeenCalled();
  });

  it('개인화 질문이 하나도 없으면 공통 질문만으로 세션을 시작한다', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    server.use(
      justThreeQuestionsHandler({ questions: ['질문1', '질문2', '질문3'] }),
      personalizedQuestionsHandler({ questions: [] }),
    );
    renderPage();

    expect(await screen.findByText('질문1')).toBeInTheDocument();
    expect(captureException).not.toHaveBeenCalled();
  });

  describe('시각이 고정된 날', () => {
    fakeClock({ now: '2026-10-18T00:00:00.000Z', only: 'Date' });

    it('본인의 최근 공개 글 10개 중 10일 이내 글만 조회한다', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0);
      const onRequest = vi.fn();
      server.use(
        justThreeQuestionsHandler({ questions: ['질문1', '질문2', '질문3'] }),
        personalizedQuestionsHandler({ questions: [], onRequest }),
      );
      renderPage();

      await screen.findByRole('textbox');

      const { searchParams } = onRequest.mock.calls[0][0] as URL;
      expect(searchParams.get('author_id')).toBe('eq.alice');
      expect(searchParams.get('visibility')).toBe('neq.private');
      expect(searchParams.get('limit')).toBe('10');
      expect(searchParams.get('created_at')).toBe('gte.2026-10-08T00:00:00.000Z');
    });
  });
});

describe('개인화 질문에 답하고 3줄쓰기를 마칠 때', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    server.use(
      justThreeQuestionsHandler({ questions: ['질문1', '질문2', '질문3'] }),
      personalizedQuestionsHandler({ questions: [{ id: 'pq-1', question: '그날 산책길에서 어떤 기분이었어요?' }] }),
      createPostHandler(),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    captureException.mockClear();
  });

  it('답한 개인화 질문은 다시 나오지 않도록 답변 시각이 기록된다', async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    server.use(answerPersonalizedQuestionsHandler({ onUpdate }));
    renderPage();

    await screen.findByText(/산책길에서 어떤 기분/);
    await answerAndAdvance(user, '답변1');
    await answerAndAdvance(user, '답변2');
    await answerAndAdvance(user, '답변3');
    await screen.findByText('게시글 상세');

    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
    const [url, body] = onUpdate.mock.calls[0];
    expect((url as URL).searchParams.get('id')).toBe('in.(pq-1)');
    expect((body as { answered_at: string }).answered_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(captureException).not.toHaveBeenCalled();
  });

  it('권한 정책 때문에 아무 행도 갱신되지 않으면 조용히 넘기지 않고 보고한다', async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    server.use(answerPersonalizedQuestionsHandler({ onUpdate, matchesNoRows: true }));
    renderPage();

    await screen.findByText(/산책길에서 어떤 기분/);
    await answerAndAdvance(user, '답변1');
    await answerAndAdvance(user, '답변2');
    await answerAndAdvance(user, '답변3');

    expect(await screen.findByText('게시글 상세')).toBeInTheDocument();
    await waitFor(() =>
      expect(captureException).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({ tags: { feature: 'personalized-questions', op: 'consume' } }),
      ),
    );
  });

  it('답변 시각 기록에 실패해도 게시글 상세로 이동한다', async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    server.use(answerPersonalizedQuestionsHandler({ onUpdate, fail: true }));
    renderPage();

    await screen.findByText(/산책길에서 어떤 기분/);
    await answerAndAdvance(user, '답변1');
    await answerAndAdvance(user, '답변2');
    await answerAndAdvance(user, '답변3');

    expect(await screen.findByText('게시글 상세')).toBeInTheDocument();
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
    expect(toastError).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(captureException).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ tags: { feature: 'personalized-questions', op: 'consume' } }),
      ),
    );
  });

  it('답한 개인화 질문이 여럿이면 한 번에 모두 기록한다', async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    server.use(
      personalizedQuestionsHandler({
        questions: [
          { id: 'pq-1', question: '첫 번째 개인화 질문입니다' },
          { id: 'pq-2', question: '두 번째 개인화 질문입니다' },
        ],
      }),
      answerPersonalizedQuestionsHandler({ onUpdate }),
    );
    renderPage();

    await screen.findByText(/개인화 질문입니다/);
    await answerAndAdvance(user, '답변1');
    await answerAndAdvance(user, '답변2');
    await answerAndAdvance(user, '답변3');
    await screen.findByText('게시글 상세');

    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
    const [url] = onUpdate.mock.calls[0];
    expect((url as URL).searchParams.get('id')).toMatch(/pq-1/);
    expect((url as URL).searchParams.get('id')).toMatch(/pq-2/);
  });

  it('상세 페이지로 떠난 뒤 소진 처리가 끝나도 다시 3줄쓰기에 들어오면 답한 질문은 나오지 않는다', async () => {
    const user = userEvent.setup();
    const queryClient = createTestQueryClient();
    const fixtures = [{ id: 'pq-1', question: PERSONALIZED_QUESTION_TEXT, answeredAt: null as string | null }];
    let finishConsuming: () => void = () => {};
    const consumingFinishes = new Promise<void>((resolve) => {
      finishConsuming = resolve;
    });
    server.use(
      personalizedQuestionsHandler({ questions: fixtures }),
      answerPersonalizedQuestionsHandler({
        respondAfter: consumingFinishes,
        onUpdate: () => {
          fixtures[0].answeredAt = '2026-10-18T00:00:00Z';
        },
      }),
    );
    const removeQueries = vi.spyOn(queryClient, 'removeQueries');
    const firstVisit = renderPage(queryClient);

    await screen.findByText(PERSONALIZED_QUESTION_TEXT);
    await answerAndAdvance(user, '답변1');
    await answerAndAdvance(user, '답변2');
    await answerAndAdvance(user, '답변3');
    await screen.findByText('게시글 상세');
    firstVisit.unmount();
    finishConsuming();
    await waitFor(() => expect(removeQueries).toHaveBeenCalledWith({ queryKey: ['justThreeQuestions'] }));
    renderPage(queryClient);

    expect(await screen.findByText('질문3')).toBeInTheDocument();
    expect(screen.queryByText(PERSONALIZED_QUESTION_TEXT)).not.toBeInTheDocument();
  });

  it('개인화 질문을 건너뛰면 답변 시각을 기록하지 않아 다시 나올 수 있다', async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    server.use(answerPersonalizedQuestionsHandler({ onUpdate }));
    renderPage();

    await screen.findByText(/산책길에서 어떤 기분/);
    await user.click(screen.getByRole('button', { name: '다른 질문' }));
    await answerAndAdvance(user, '답변1');
    await answerAndAdvance(user, '답변2');
    await answerAndAdvance(user, '답변3');
    await screen.findByText('게시글 상세');

    expect(onUpdate).not.toHaveBeenCalled();
  });
});
