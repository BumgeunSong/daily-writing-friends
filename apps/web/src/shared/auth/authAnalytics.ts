import type { AuthChangeEvent } from '@supabase/supabase-js';
import type { AuthUser } from '@/shared/auth/authTypes';
import { identifyUser, resetAnalytics } from '@/shared/lib/analytics';
import { clearJoinFunnelEntry } from '@/shared/lib/joinFunnelAnalytics';

/**
 * 인증 상태 변화를 분석 식별자에 반영한다.
 * 세션이 있으면 users.id만 식별하고, 로그아웃하면 이전 사용자와 분리한다.
 * 첫 방문의 미로그인 INITIAL_SESSION은 익명 방문자를 새로 만들지 않도록 건드리지 않는다.
 */
export const syncAuthAnalytics = (
  event: AuthChangeEvent,
  user: Pick<AuthUser, 'uid'> | null,
): void => {
  if (user) {
    identifyUser(user.uid);
    return;
  }
  if (event === 'SIGNED_OUT') {
    resetAnalytics();
    clearJoinFunnelEntry();
  }
};
