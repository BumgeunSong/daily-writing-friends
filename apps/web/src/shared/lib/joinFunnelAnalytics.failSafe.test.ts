// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeEnv, fakePosthog, fakeStorage } from '@/test/doubles';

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
      trackLoginStarted,
      trackLoginFailed,
      trackSignupCompleted,
      trackJoinFormViewed,
      trackJoinSubmitted,
    } = await loadJoinFunnel();
    await initAnalytics();

    expect(() => {
      trackJoinViewed({ source: 'join', isLoggedIn: false });
      trackJoinCtaClicked({ cta: 'join_intro', isLoggedIn: false, cohort: 34 });
      trackLoginStarted({ method: 'google' });
      trackLoginFailed({ method: 'email', reason: 'network' });
      trackSignupCompleted('email');
      trackJoinFormViewed({ isMember: false, cohort: 34 });
      trackJoinSubmitted({ isMember: false, cohort: 34 });
    }).not.toThrow();
    expect(posthog.sentEvents).toEqual([]);
  });
});

describe('저장소 실패 격리', () => {
  fakeEnv({
    PROD: true,
    VITE_POSTHOG_KEY: 'phc_test_key',
    VITE_POSTHOG_HOST: 'https://eu.i.posthog.com',
  });
  fakeStorage({ get: 'throw', set: 'throw', remove: 'throw' });
  const posthog = fakePosthog();

  beforeEach(() => {
    window.localStorage.clear();
  });

  it('저장소가 던져도 이벤트 함수가 던지지 않고 진입 속성 없이 이벤트를 보낸다', async () => {
    const { initAnalytics } = await loadAnalytics();
    const {
      trackJoinViewed,
      trackJoinCtaClicked,
      trackLoginStarted,
      trackLoginFailed,
      trackSignupCompleted,
      trackJoinFormViewed,
      trackJoinSubmitted,
    } = await loadJoinFunnel();
    await initAnalytics();

    expect(() => {
      trackJoinViewed({
        source: 'preview',
        isLoggedIn: false,
        search: '?utm_source=newsletter',
      });
      trackJoinCtaClicked({ cta: 'preview_join', isLoggedIn: false });
      trackLoginStarted({ method: 'google' });
      trackLoginFailed({ method: 'email', reason: 'otp_invalid' });
      trackSignupCompleted('email');
      trackJoinFormViewed({ isMember: false, cohort: 34 });
      trackJoinSubmitted({ isMember: false, cohort: 34 });
    }).not.toThrow();

    expect(posthog.sentEvents.at(-1)).toEqual({
      event: 'join_submitted',
      properties: { is_member: false, cohort: 34 },
    });
  });
});
