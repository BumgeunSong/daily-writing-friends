import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { makeCommentRow, makeReactionRow, type ReactionRowWire } from '@/test/fixtures/comment';
import { commentsHandler } from '@/test/msw/handlers/comments';
import { supabaseFallthrough } from '@/test/msw/handlers/supabaseFallthrough';
import { server } from '@/test/msw/server';
import { withProviders } from '@/test/utils/withProviders';

import ReactionList from './ReactionList';

import type * as UseAuthModule from '@/shared/hooks/useAuth';

// 부하가 큰 머신에서는 스켈레톤이 풀리는 데만 수 초가 걸려 기본 5초 제한을 넘긴다.
vi.setConfig({ testTimeout: 15_000 });

const ALICE = { uid: 'alice', email: 'alice@test.local', displayName: 'Alice', photoURL: null };

vi.mock('@/shared/hooks/useAuth', async () => {
  const actual = await vi.importActual<typeof UseAuthModule>('@/shared/hooks/useAuth');
  return {
    ...actual,
    useAuth: () => ({
      authState: { status: 'signedIn', user: ALICE },
      currentUser: ALICE,
      verifiedUser: ALICE,
      loading: false,
    }),
    AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  };
});

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';
const REACTIONS_URL = `${SUPABASE_URL}/rest/v1/reactions`;
const COMMENT = makeCommentRow({ id: 'c1', post_id: 'p1' });

/**
 * In-memory reactions table that enforces the (comment, user, emoji) unique
 * index like Postgres does. `otherDeviceReactsOnNextLookup` makes the same
 * user's other device insert the identical reaction right after our
 * "already reacted?" lookup answers, i.e. before our own insert lands.
 */
function reactionsTable({
  otherDeviceReactsOnNextLookup,
  existingRows = [],
}: {
  otherDeviceReactsOnNextLookup: boolean;
  existingRows?: ReactionRowWire[];
}) {
  const rows: ReactionRowWire[] = [...existingRows];
  let raceArmed = otherDeviceReactsOnNextLookup;

  server.use(
    commentsHandler({ comments: [COMMENT] }),
    http.get(REACTIONS_URL, ({ request }) => {
      const params = new URL(request.url).searchParams;
      const isLookupForUser = params.has('user_id');
      const snapshot = [...rows];
      if (isLookupForUser && raceArmed) {
        raceArmed = false;
        queueMicrotask(() =>
          rows.push(makeReactionRow({ id: 'other-device', comment_id: 'c1', user_id: 'alice', reaction_type: '👍' })),
        );
      }
      if (!isLookupForUser) return HttpResponse.json(snapshot);
      const wantedEmoji = params.get('reaction_type')?.replace(/^eq\./, '');
      return HttpResponse.json(
        snapshot.filter((r) => r.user_id === 'alice' && (!wantedEmoji || r.reaction_type === wantedEmoji)),
      );
    }),
    http.post(REACTIONS_URL, async ({ request }) => {
      const row = (await request.json()) as ReactionRowWire;
      const duplicate = rows.some(
        (r) => r.comment_id === row.comment_id && r.user_id === row.user_id && r.reaction_type === row.reaction_type,
      );
      if (duplicate) {
        return HttpResponse.json(
          {
            code: '23505',
            details: null,
            hint: null,
            message: 'duplicate key value violates unique constraint "idx_reactions_comment_user_type"',
          },
          { status: 409 },
        );
      }
      rows.push(row);
      return new HttpResponse(null, { status: 201 });
    }),
    supabaseFallthrough(),
  );
}

async function pickEmoji(emoji: string) {
  const user = userEvent.setup({ delay: null });
  // 반응 목록이 스켈레톤에서 풀리기까지 부하에 따라 1초를 넘길 수 있다.
  await user.click(await screen.findByTestId('reaction-button', undefined, { timeout: 5000 }));
  await user.click(await screen.findByRole('button', { name: emoji }));
}

function renderReactionList() {
  const { Wrapper } = withProviders();
  render(
    <MemoryRouter>
      <Wrapper>
        <ReactionList entity={{ type: 'comment', boardId: 'b1', postId: 'p1', commentId: 'c1' }} />
      </Wrapper>
    </MemoryRouter>,
  );
}

async function reactWithThumbsUp() {
  renderReactionList();
  await pickEmoji('👍');
}

const myThumbsUpChip = () => screen.findByRole('button', { name: '👍 1' });

describe('reacting to a comment', () => {
  it('shows my 👍 as a reaction and closes the picker', async () => {
    reactionsTable({ otherDeviceReactsOnNextLookup: false });

    await reactWithThumbsUp();

    expect(await myThumbsUpChip()).toBeInTheDocument();
    expect(screen.queryByTestId('emoji-picker')).not.toBeInTheDocument();
  });

  it('shows my 👍 as a reaction when the same reaction from another device lands at the same moment', async () => {
    reactionsTable({ otherDeviceReactsOnNextLookup: true });

    await reactWithThumbsUp();

    expect(await myThumbsUpChip()).toBeInTheDocument();
    expect(screen.queryByTestId('emoji-picker')).not.toBeInTheDocument();
  });
});

describe('reacting with a second, different emoji', () => {
  it('shows both my 👍 and my 🔥 on the comment', async () => {
    reactionsTable({
      otherDeviceReactsOnNextLookup: false,
      existingRows: [makeReactionRow({ id: 'mine-thumbs', comment_id: 'c1', user_id: 'alice', reaction_type: '👍' })],
    });
    renderReactionList();
    expect(await myThumbsUpChip()).toBeInTheDocument();

    await pickEmoji('🔥');

    expect(await screen.findByRole('button', { name: '🔥 1' })).toBeInTheDocument();
    expect(await myThumbsUpChip()).toBeInTheDocument();
    expect(screen.queryByTestId('emoji-picker')).not.toBeInTheDocument();
  });
});

describe('picking the same emoji again', () => {
  it('keeps a single 👍 and closes the picker', async () => {
    reactionsTable({ otherDeviceReactsOnNextLookup: false });
    renderReactionList();
    await pickEmoji('👍');
    expect(await myThumbsUpChip()).toBeInTheDocument();

    await pickEmoji('👍');

    expect(await myThumbsUpChip()).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '👍 2' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('emoji-picker')).not.toBeInTheDocument();
  });
});
