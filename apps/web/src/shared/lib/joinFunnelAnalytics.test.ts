// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeClock, fakeEnv, fakePosthog } from '@/test/doubles';

const ALLOWED_PROPERTY_KEYS = [
  'source',
  'cta',
  'is_logged_in',
  'is_member',
  'cohort',
  'signup_method',
  'method',
  'reason',
  'entry_source',
  'entry_cta',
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

  beforeEach(() => {
    window.localStorage.clear();
  });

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
      trackLoginStarted,
      trackLoginFailed,
      trackSignupCompleted,
      trackJoinFormViewed,
      trackJoinSubmitted,
    } = await setup();

    trackJoinViewed({ source: 'preview', isLoggedIn: false, search: '?utm_source=newsletter' });
    trackJoinCtaClicked({ cta: 'join_intro', isLoggedIn: false, cohort: 34 });
    trackLoginStarted({ method: 'google' });
    trackLoginFailed({ method: 'email', reason: 'unknown' });
    trackSignupCompleted('email');
    trackJoinFormViewed({ isMember: false, cohort: 34 });
    trackJoinSubmitted({ isMember: false, cohort: 34 });

    const emittedKeys = posthog.sentEvents.flatMap((event) => Object.keys(event.properties ?? {}));
    const allowed = new Set(ALLOWED_PROPERTY_KEYS);

    expect(emittedKeys.filter((key) => !allowed.has(key))).toEqual([]);
    expect(emittedKeys.length).toBeGreaterThan(0);
  });
});

describe('로그인 이벤트 속성 계약', () => {
  declareProductionAnalytics();
  const posthog = fakePosthog();

  beforeEach(() => {
    window.localStorage.clear();
  });

  it('login_started는 method와 알 수 있는 회원 여부만 보낸다', async () => {
    const { trackLoginStarted } = await setup();

    trackLoginStarted({ method: 'google' });
    trackLoginStarted({ method: 'email', isMember: false });

    expect(posthog.sentEvents).toEqual([
      { event: 'login_started', properties: { method: 'google' } },
      { event: 'login_started', properties: { method: 'email', is_member: false } },
    ]);
  });

  it('login_failed는 method와 enum reason만 보낸다', async () => {
    const { trackLoginFailed } = await setup();

    trackLoginFailed({ method: 'google', reason: 'oauth_error' });
    trackLoginFailed({ method: 'email', reason: 'otp_invalid' });
    trackLoginFailed({ method: 'email', reason: 'invalid_credentials' });
    trackLoginFailed({ method: 'email', reason: 'network' });
    trackLoginFailed({ method: 'email', reason: 'unknown' });

    expect(posthog.sentEvents).toEqual([
      { event: 'login_failed', properties: { method: 'google', reason: 'oauth_error' } },
      { event: 'login_failed', properties: { method: 'email', reason: 'otp_invalid' } },
      {
        event: 'login_failed',
        properties: { method: 'email', reason: 'invalid_credentials' },
      },
      { event: 'login_failed', properties: { method: 'email', reason: 'network' } },
      { event: 'login_failed', properties: { method: 'email', reason: 'unknown' } },
    ]);
  });

  it('로그인 실패 이유는 에러 문자열을 보내지 않고 enum으로 바꾼다', async () => {
    const { toLoginFailureReason } = await setup();

    expect(toLoginFailureReason(new TypeError('Failed to fetch'))).toBe('network');
    expect(toLoginFailureReason({ message: 'Invalid login credentials' })).toBe(
      'invalid_credentials',
    );
    expect(toLoginFailureReason({ code: 'otp_expired', message: 'OTP expired' })).toBe(
      'otp_invalid',
    );
    expect(toLoginFailureReason(new Error('me@example.com'))).toBe('unknown');
    expect(toLoginFailureReason(new Error('login failed'), 'oauth_error')).toBe('oauth_error');
  });

  it('로그인 이벤트는 입력에 끼어든 이름·이메일 필드를 보내지 않는다', async () => {
    const { trackLoginStarted } = await setup();
    const inputWithPii = {
      method: 'google' as const,
      email: 'me@example.com',
      name: '김철수',
      nickname: '철수',
    };

    trackLoginStarted(inputWithPii);

    expect(posthog.sentEvents).toEqual([
      { event: 'login_started', properties: { method: 'google' } },
    ]);
  });
});

describe('진입 경로 속성 계약', () => {
  declareProductionAnalytics();
  const posthog = fakePosthog();

  beforeEach(() => {
    window.localStorage.clear();
  });

  it('진입 경로와 첫 방문 UTM을 signup_completed, join_form_viewed, join_submitted에 붙인다', async () => {
    const {
      trackJoinViewed,
      trackJoinCtaClicked,
      trackSignupCompleted,
      trackJoinFormViewed,
      trackJoinSubmitted,
    } = await setup();

    trackJoinViewed({
      source: 'preview',
      isLoggedIn: false,
      search: '?utm_source=newsletter&utm_medium=email&utm_campaign=cohort_34',
    });
    trackJoinCtaClicked({ cta: 'preview_join', isLoggedIn: false });
    trackSignupCompleted('google');
    trackJoinFormViewed({ isMember: false, cohort: 34 });
    trackJoinSubmitted({ isMember: false, cohort: 34 });

    const entryProperties = {
      entry_source: 'preview',
      entry_cta: 'preview_join',
      utm_source: 'newsletter',
      utm_medium: 'email',
      utm_campaign: 'cohort_34',
    };
    expect(posthog.sentEvents).toEqual([
      {
        event: 'join_viewed',
        properties: {
          source: 'preview',
          is_logged_in: false,
          utm_source: 'newsletter',
          utm_medium: 'email',
          utm_campaign: 'cohort_34',
        },
      },
      { event: 'join_cta_clicked', properties: { cta: 'preview_join', is_logged_in: false } },
      { event: 'signup_completed', properties: { signup_method: 'google', ...entryProperties } },
      {
        event: 'join_form_viewed',
        properties: { is_member: false, cohort: 34, ...entryProperties },
      },
      {
        event: 'join_submitted',
        properties: { is_member: false, cohort: 34, ...entryProperties },
      },
    ]);
  });

  it('entry_source와 첫 UTM은 유지하고 entry_cta는 마지막 CTA로 갱신한다', async () => {
    const { trackJoinViewed, trackJoinCtaClicked, trackJoinSubmitted } = await setup();

    trackJoinViewed({ source: 'preview', isLoggedIn: false, search: '?utm_source=first' });
    trackJoinViewed({ source: 'join', isLoggedIn: false, search: '?utm_source=second' });
    trackJoinCtaClicked({ cta: 'settings_next_cohort', isLoggedIn: true });
    trackJoinCtaClicked({ cta: 'join_intro', isLoggedIn: true });
    trackJoinSubmitted({ isMember: true, cohort: 34 });

    expect(posthog.sentEvents.at(-1)).toEqual({
      event: 'join_submitted',
      properties: {
        is_member: true,
        cohort: 34,
        entry_source: 'preview',
        entry_cta: 'join_intro',
        utm_source: 'first',
      },
    });
  });

  it('처음 본 join_viewed에 안전하지 않은 UTM만 있으면 UTM 속성을 붙이지 않는다', async () => {
    const { trackJoinViewed, trackJoinSubmitted } = await setup();

    trackJoinViewed({
      source: 'join',
      isLoggedIn: false,
      search: '?utm_source=me%40example.com&utm_medium=%EA%B9%80%EC%B2%A0%EC%88%98',
    });
    trackJoinSubmitted({ isMember: false, cohort: 34 });

    expect(posthog.sentEvents.at(-1)).toEqual({
      event: 'join_submitted',
      properties: { is_member: false, cohort: 34, entry_source: 'join' },
    });
  });

  it('첫 페이지 진입의 UTM은 join_viewed의 UTM보다 먼저 저장되어 유지된다', async () => {
    const { recordFirstVisitCampaign, trackJoinViewed, trackJoinSubmitted } = await setup();

    recordFirstVisitCampaign('?utm_source=first&utm_medium=email');
    trackJoinViewed({ source: 'join', isLoggedIn: false, search: '?utm_source=second' });
    trackJoinSubmitted({ isMember: false, cohort: 34 });

    expect(posthog.sentEvents.at(-1)).toEqual({
      event: 'join_submitted',
      properties: {
        is_member: false,
        cohort: 34,
        entry_source: 'join',
        utm_source: 'first',
        utm_medium: 'email',
      },
    });
  });

  it('로그아웃하면 저장한 진입 정보를 지워 다음 사용자에게 남기지 않는다', async () => {
    const { syncAuthAnalytics } = await import('@/shared/auth/authAnalytics');
    const { trackJoinViewed, trackJoinCtaClicked, trackJoinSubmitted } = await setup();

    trackJoinViewed({ source: 'preview', isLoggedIn: false, search: '?utm_source=newsletter' });
    trackJoinCtaClicked({ cta: 'preview_join', isLoggedIn: false });
    syncAuthAnalytics('SIGNED_OUT', null);
    trackJoinSubmitted({ isMember: true, cohort: 34 });

    expect(posthog.sentEvents.at(-1)).toEqual({
      event: 'join_submitted',
      properties: { is_member: true, cohort: 34 },
    });
  });
});

describe('진입 정보 만료', () => {
  declareProductionAnalytics();
  const clock = fakeClock({ now: '2026-01-01T00:00:00Z' });
  const posthog = fakePosthog();

  beforeEach(() => {
    window.localStorage.clear();
  });

  it('처음 저장한 시점에서 30일이 지나면 진입 속성을 붙이지 않는다', async () => {
    const { trackJoinViewed, trackJoinCtaClicked, trackJoinSubmitted } = await setup();

    trackJoinViewed({ source: 'preview', isLoggedIn: false, search: '?utm_source=newsletter' });
    trackJoinCtaClicked({ cta: 'preview_join', isLoggedIn: false });
    clock.advance(30 * 24 * 60 * 60 * 1000 + 1);
    trackJoinSubmitted({ isMember: false, cohort: 34 });

    expect(posthog.sentEvents.at(-1)).toEqual({
      event: 'join_submitted',
      properties: { is_member: false, cohort: 34 },
    });
  });

  it('30일 안이면 진입 속성을 유지한다', async () => {
    const { trackJoinViewed, trackJoinSubmitted } = await setup();

    trackJoinViewed({ source: 'preview', isLoggedIn: false });
    clock.advance(29 * 24 * 60 * 60 * 1000);
    trackJoinSubmitted({ isMember: false, cohort: 34 });

    expect(posthog.sentEvents.at(-1)).toEqual({
      event: 'join_submitted',
      properties: { is_member: false, cohort: 34, entry_source: 'preview' },
    });
  });
});
