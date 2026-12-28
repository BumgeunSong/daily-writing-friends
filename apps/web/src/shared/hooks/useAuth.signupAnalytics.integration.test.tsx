import { act, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { signInWithEmail, signOutUser } from '@/shared/auth/supabaseAuth';
import { initAnalytics } from '@/shared/lib/analytics';
import { fakeEnv, fakePosthog } from '@/test/doubles';
import { server } from '@/test/msw/server';
import { supabaseFallthrough } from '@/test/msw/handlers/supabaseFallthrough';
import { withProviders } from '@/test/utils/withProviders';
import { useAuth } from './useAuth';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';
const NEW_USER_ID = '22222222-2222-4222-8222-222222222222';
const EXISTING_USER_ID = '33333333-3333-4333-8333-333333333333';

fakeEnv({
  PROD: true,
  VITE_POSTHOG_KEY: 'phc_test_key',
  VITE_POSTHOG_HOST: 'https://eu.i.posthog.com',
});
const posthog = fakePosthog();

function AuthProbe() {
  const { currentUser } = useAuth();
  return <div>{currentUser ? currentUser.uid : 'signed-out'}</div>;
}

function renderAuthProbe() {
  const { Wrapper } = withProviders();
  return render(
    <MemoryRouter>
      <Wrapper>
        <AuthProbe />
      </Wrapper>
    </MemoryRouter>,
  );
}

function stubAuthSession(userId: string): void {
  server.use(
    http.post(`${SUPABASE_URL}/auth/v1/token`, () =>
      HttpResponse.json({
        access_token: 'test-access-token',
        token_type: 'bearer',
        expires_in: 3600,
        refresh_token: 'test-refresh-token',
        user: {
          id: userId,
          email: `${userId}@test.local`,
          app_metadata: { provider: 'email' },
          aud: 'authenticated',
          role: 'authenticated',
        },
      }),
    ),
    http.get(`${SUPABASE_URL}/auth/v1/user`, () =>
      HttpResponse.json({
        id: userId,
        email: `${userId}@test.local`,
        app_metadata: { provider: 'email' },
        aud: 'authenticated',
        role: 'authenticated',
      }),
    ),
  );
}

function stubUsersMissing(): void {
  server.use(
    http.get(`${SUPABASE_URL}/rest/v1/user_board_permissions`, () => HttpResponse.json([])),
    http.get(`${SUPABASE_URL}/rest/v1/users`, () =>
      HttpResponse.json(
        {
          code: 'PGRST116',
          details: null,
          hint: null,
          message: 'JSON object requested, multiple (or no) rows returned',
        },
        { status: 406 },
      ),
    ),
    http.post(`${SUPABASE_URL}/rest/v1/users`, () => new HttpResponse(null, { status: 201 })),
    supabaseFallthrough(),
  );
}

function stubUsersPresent(userId: string): void {
  server.use(
    http.get(`${SUPABASE_URL}/rest/v1/user_board_permissions`, () => HttpResponse.json([])),
    http.get(`${SUPABASE_URL}/rest/v1/users`, () =>
      HttpResponse.json({
        id: userId,
        real_name: '기존 회원',
        nickname: '기존',
        email: `${userId}@test.local`,
        profile_photo_url: null,
        bio: null,
        phone_number: null,
        kakao_id: null,
        referrer: null,
        onboarding_complete: true,
        timezone: null,
        known_buddy_uid: null,
      }),
    ),
    supabaseFallthrough(),
  );
}

async function signInAndWait(userId: string): Promise<void> {
  await act(async () => {
    await signInWithEmail(`${userId}@test.local`, 'pw');
  });
  expect(await screen.findByText(userId)).toBeInTheDocument();
}

beforeEach(async () => {
  await initAnalytics();
});

afterEach(async () => {
  await act(async () => {
    await signOutUser();
  });
  window.localStorage.clear();
});

describe('signup_completed 이벤트', () => {
  it('처음 만든 회원이면 세션이 끝난 뒤 signup_completed를 한 번 보낸다', async () => {
    stubAuthSession(NEW_USER_ID);
    stubUsersMissing();
    renderAuthProbe();

    await signInAndWait(NEW_USER_ID);

    await waitFor(() => {
      expect(posthog.sentEvents).toEqual([
        { event: 'signup_completed', properties: { signup_method: 'email' } },
      ]);
    });
  });

  it('이미 users 행이 있는 회원이면 signup_completed를 보내지 않는다', async () => {
    stubAuthSession(EXISTING_USER_ID);
    stubUsersPresent(EXISTING_USER_ID);
    renderAuthProbe();

    await signInAndWait(EXISTING_USER_ID);
    await waitFor(() => {
      expect(posthog.sentEvents).toEqual([]);
    });
  });
});
