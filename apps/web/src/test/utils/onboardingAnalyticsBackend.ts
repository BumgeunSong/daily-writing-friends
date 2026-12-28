import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { supabaseFallthrough } from '@/test/msw/handlers/supabaseFallthrough';

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';
export const ONBOARDING_UID = '11111111-1111-4111-8111-111111111111';
export const ONBOARDING_EMAIL = `${ONBOARDING_UID}@test.local`;

const ONBOARDING_USER_ROW = {
  id: ONBOARDING_UID,
  real_name: '홍길동',
  nickname: '글쓴이',
  email: ONBOARDING_EMAIL,
  profile_photo_url: null,
  bio: null,
  phone_number: null,
  kakao_id: null,
  referrer: null,
  onboarding_complete: false,
  timezone: null,
  known_buddy_uid: null,
};

export interface OnboardingWriteCounts {
  userPatches: number;
  waitlistPosts: number;
}

export interface OnboardingBackendOptions {
  waitlistStatus?: number;
}

export function stubOnboardingBackend(
  counts: OnboardingWriteCounts,
  { waitlistStatus = 201 }: OnboardingBackendOptions = {},
): void {
  server.use(
    http.get(`${SUPABASE_URL}/rest/v1/app_config`, () => HttpResponse.json([])),
    http.get(`${SUPABASE_URL}/rest/v1/boards`, () =>
      HttpResponse.json({
        id: 'board-34',
        title: '매일 글쓰기 프렌즈',
        description: '',
        first_day: '2027-01-04T00:00:00Z',
        last_day: '2027-02-01T00:00:00Z',
        cohort: 34,
        created_at: '2026-12-01T00:00:00Z',
      }),
    ),
    http.get(`${SUPABASE_URL}/rest/v1/board_waiting_users`, () => HttpResponse.json([])),
    http.get(`${SUPABASE_URL}/rest/v1/user_board_permissions`, () => HttpResponse.json([])),
    http.get(`${SUPABASE_URL}/rest/v1/newsletter_subscriptions`, () => HttpResponse.json([])),
    http.get(`${SUPABASE_URL}/rest/v1/users`, ({ request }) => {
      const accept = request.headers.get('accept') ?? '';
      return HttpResponse.json(
        accept.includes('application/vnd.pgrst.object+json')
          ? ONBOARDING_USER_ROW
          : [ONBOARDING_USER_ROW],
      );
    }),
    http.patch(`${SUPABASE_URL}/rest/v1/users`, () => {
      counts.userPatches += 1;
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`${SUPABASE_URL}/rest/v1/board_waiting_users`, () => {
      counts.waitlistPosts += 1;
      if (waitlistStatus >= 400) {
        return HttpResponse.json({ message: 'waitlist failed' }, { status: waitlistStatus });
      }
      return new HttpResponse(null, { status: waitlistStatus });
    }),
    supabaseFallthrough(),
  );
}
