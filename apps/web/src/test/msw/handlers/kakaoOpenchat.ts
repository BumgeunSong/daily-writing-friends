import { http, HttpResponse } from 'msw';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';
const KAKAO_OPENCHAT_URL = `${SUPABASE_URL}/rest/v1/kakao_openchat`;

export interface KakaoOpenchatRow {
  link: string | null;
  join_code: string | null;
}

/** MSW handler for `GET /rest/v1/kakao_openchat?select=link,join_code`. */
export function kakaoOpenchatHandler(row: KakaoOpenchatRow | null) {
  return http.get(KAKAO_OPENCHAT_URL, () => HttpResponse.json(row ? [row] : []));
}

/** Convenience: always returns 500. Used to drive the lookup-failed branch. */
export function kakaoOpenchatErrorHandler() {
  return http.get(KAKAO_OPENCHAT_URL, () => HttpResponse.json({ message: 'boom' }, { status: 500 }));
}
