import { describe, expect, it } from 'vitest';
import { fakeEnv, fakePosthog } from '@/test/doubles';

const ALLOWED_PROPERTY_KEYS = [
  'source',
  'cta',
  'is_logged_in',
  'is_member',
  'cohort',
  'signup_method',
  'utm_source',
  'utm_medium',
  'utm_campaign',
];

const loadAnalytics = async () => import('./analytics');
const loadJoinFunnel = async () => import('./joinFunnelAnalytics');

const setup = async () => {
  const analytics = await loadAnalytics();
  const joinFunnel = await loadJoinFunnel();
  await analytics.initAnalytics();
  return joinFunnel;
};

const declareProductionAnalytics = (): void => {
  fakeEnv({
    PROD: true,
    VITE_POSTHOG_KEY: 'phc_test_key',
    VITE_POSTHOG_HOST: 'https://eu.i.posthog.com',
  });
};

describe('신청 퍼널 이벤트 속성 계약', () => {
  declareProductionAnalytics();
  const posthog = fakePosthog();

  it('join_viewed는 유입 라우트와 안전한 UTM 토큰만 보낸다', async () => {
    const { trackJoinViewed } = await setup();

    trackJoinViewed({
      source: 'join',
      isLoggedIn: false,
      search: '?utm_source=newsletter&utm_medium=email&utm_campaign=cohort_34',
    });

    expect(posthog.sentEvents).toEqual([
      {
        event: 'join_viewed',
        properties: {
          source: 'join',
          is_logged_in: false,
          utm_source: 'newsletter',
          utm_medium: 'email',
          utm_campaign: 'cohort_34',
        },
      },
    ]);
  });

  it('join_viewed는 이메일·이름·긴 값이 든 UTM을 버린다', async () => {
    const { trackJoinViewed } = await setup();

    trackJoinViewed({
      source: 'preview',
      isLoggedIn: true,
      search:
        '?utm_source=me%40example.com&utm_medium=%EA%B9%80%EC%B2%A0%EC%88%98&utm_campaign=this_campaign_token_is_far_too_long_for_the_enum',
    });

    expect(posthog.sentEvents).toEqual([
      {
        event: 'join_viewed',
        properties: { source: 'preview', is_logged_in: true },
      },
    ]);
  });

  it('join_viewed는 입력에 끼어든 이름·이메일·닉네임 필드를 보내지 않는다', async () => {
    const { trackJoinViewed } = await setup();
    const inputWithPii = {
      source: 'join' as const,
      isLoggedIn: false,
      email: 'me@example.com',
      name: '김철수',
      nickname: '철수',
      search: '',
    };

    trackJoinViewed(inputWithPii);

    expect(posthog.sentEvents).toEqual([
      {
        event: 'join_viewed',
        properties: { source: 'join', is_logged_in: false },
      },
    ]);
  });

  it('join_cta_clicked는 CTA 종류와 회원 구분, 기수만 보낸다', async () => {
    const { trackJoinCtaClicked } = await setup();

    trackJoinCtaClicked({ cta: 'preview_join', isLoggedIn: true });
    trackJoinCtaClicked({
      cta: 'settings_next_cohort',
      isLoggedIn: true,
      isMember: true,
      cohort: 34,
    });

    expect(posthog.sentEvents).toEqual([
      {
        event: 'join_cta_clicked',
        properties: { cta: 'preview_join', is_logged_in: true },
      },
      {
        event: 'join_cta_clicked',
        properties: {
          cta: 'settings_next_cohort',
          is_logged_in: true,
          is_member: true,
          cohort: 34,
        },
      },
    ]);
  });

  it('signup_completed는 알려진 가입 방법만 보낸다', async () => {
    const { trackSignupCompleted, resolveSignupMethod } = await setup();

    trackSignupCompleted(resolveSignupMethod('google'));
    trackSignupCompleted(resolveSignupMethod('email'));
    trackSignupCompleted(resolveSignupMethod('unknown-provider'));

    expect(posthog.sentEvents).toEqual([
      { event: 'signup_completed', properties: { signup_method: 'google' } },
      { event: 'signup_completed', properties: { signup_method: 'email' } },
      { event: 'signup_completed', properties: {} },
    ]);
  });

  it('join_form_viewed와 join_submitted는 회원 구분과 양의 기수만 보낸다', async () => {
    const { trackJoinFormViewed, trackJoinSubmitted } = await setup();

    trackJoinFormViewed({ isMember: false, cohort: 34 });
    trackJoinFormViewed({ isMember: true, cohort: 0 });
    trackJoinSubmitted({ isMember: true, cohort: 34 });

    expect(posthog.sentEvents).toEqual([
      { event: 'join_form_viewed', properties: { is_member: false, cohort: 34 } },
      { event: 'join_form_viewed', properties: { is_member: true } },
      { event: 'join_submitted', properties: { is_member: true, cohort: 34 } },
    ]);
  });

  it('모든 이벤트 속성 키가 허용 목록 안에 있다', async () => {
    const {
      trackJoinViewed,
      trackJoinCtaClicked,
      trackSignupCompleted,
      trackJoinFormViewed,
      trackJoinSubmitted,
    } = await setup();

    trackJoinViewed({ source: 'preview', isLoggedIn: false, search: '?utm_source=newsletter' });
    trackJoinCtaClicked({ cta: 'join_intro', isLoggedIn: false, cohort: 34 });
    trackSignupCompleted('email');
    trackJoinFormViewed({ isMember: false, cohort: 34 });
    trackJoinSubmitted({ isMember: false, cohort: 34 });

    const emittedKeys = posthog.sentEvents.flatMap((event) => Object.keys(event.properties ?? {}));
    const allowed = new Set(ALLOWED_PROPERTY_KEYS);

    expect(emittedKeys.filter((key) => !allowed.has(key))).toEqual([]);
    expect(emittedKeys.length).toBeGreaterThan(0);
  });
});
