import { describe, expect, it } from 'vitest';
import { fakeEnv, fakePosthog } from '@/test/doubles';

const loadAnalytics = async () => import('./analytics');
const loadJoinFunnel = async () => import('./joinFunnelAnalytics');

describe('신청 퍼널 이벤트 실패 격리', () => {
  fakeEnv({
    PROD: true,
    VITE_POSTHOG_KEY: 'phc_test_key',
    VITE_POSTHOG_HOST: 'https://eu.i.posthog.com',
  });
  const posthog = fakePosthog({ capture: 'throw' });

  it('PostHog capture가 던져도 모든 이벤트 함수가 던지지 않는다', async () => {
    const { initAnalytics } = await loadAnalytics();
    const {
      trackJoinViewed,
      trackJoinCtaClicked,
      trackSignupCompleted,
      trackJoinFormViewed,
      trackJoinSubmitted,
    } = await loadJoinFunnel();
    await initAnalytics();

    expect(() => {
      trackJoinViewed({ source: 'join', isLoggedIn: false });
      trackJoinCtaClicked({ cta: 'join_intro', isLoggedIn: false, cohort: 34 });
      trackSignupCompleted('email');
      trackJoinFormViewed({ isMember: false, cohort: 34 });
      trackJoinSubmitted({ isMember: false, cohort: 34 });
    }).not.toThrow();
    expect(posthog.sentEvents).toEqual([]);
  });
});
