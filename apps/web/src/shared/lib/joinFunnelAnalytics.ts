import { captureEvent, type AnalyticsEventProperties } from '@/shared/lib/analytics';
import { swallowSync } from '@/shared/utils/swallowError';

export const JOIN_FUNNEL_EVENTS = {
  JOIN_VIEWED: 'join_viewed',
  JOIN_CTA_CLICKED: 'join_cta_clicked',
  SIGNUP_COMPLETED: 'signup_completed',
  JOIN_FORM_VIEWED: 'join_form_viewed',
  JOIN_SUBMITTED: 'join_submitted',
} as const;

export type JoinFunnelEventName = (typeof JOIN_FUNNEL_EVENTS)[keyof typeof JOIN_FUNNEL_EVENTS];

export const JOIN_FUNNEL_PROPERTY_KEYS = {
  SOURCE: 'source',
  CTA: 'cta',
  IS_LOGGED_IN: 'is_logged_in',
  IS_MEMBER: 'is_member',
  COHORT: 'cohort',
  SIGNUP_METHOD: 'signup_method',
  UTM_SOURCE: 'utm_source',
  UTM_MEDIUM: 'utm_medium',
  UTM_CAMPAIGN: 'utm_campaign',
} as const;

export type JoinFunnelPropertyKey =
  (typeof JOIN_FUNNEL_PROPERTY_KEYS)[keyof typeof JOIN_FUNNEL_PROPERTY_KEYS];

export const JOIN_FUNNEL_PROPERTY_KEY_LIST: readonly JoinFunnelPropertyKey[] =
  Object.values(JOIN_FUNNEL_PROPERTY_KEYS);

export const JOIN_VIEW_SOURCES = {
  JOIN: 'join',
  PREVIEW: 'preview',
} as const;

export type JoinViewSource = (typeof JOIN_VIEW_SOURCES)[keyof typeof JOIN_VIEW_SOURCES];

export const JOIN_CTA_SOURCES = {
  JOIN_INTRO: 'join_intro',
  PREVIEW_JOIN: 'preview_join',
  SETTINGS_NEXT_COHORT: 'settings_next_cohort',
} as const;

export type JoinCtaSource = (typeof JOIN_CTA_SOURCES)[keyof typeof JOIN_CTA_SOURCES];

export const SIGNUP_METHODS = {
  EMAIL: 'email',
  GOOGLE: 'google',
} as const;

export type SignupMethod = (typeof SIGNUP_METHODS)[keyof typeof SIGNUP_METHODS];

const CAMPAIGN_QUERY_KEYS = [
  JOIN_FUNNEL_PROPERTY_KEYS.UTM_SOURCE,
  JOIN_FUNNEL_PROPERTY_KEYS.UTM_MEDIUM,
  JOIN_FUNNEL_PROPERTY_KEYS.UTM_CAMPAIGN,
] as const;

const SAFE_CAMPAIGN_TOKEN = /^[a-z0-9][a-z0-9_-]{0,31}$/;

/**
 * UTM 쿼리값을 짧은 소문자 토큰만 남긴다. 이메일·이름처럼 자유 입력이 섞인 값은 버린다.
 */
export const readCampaignProperties = (search: string): AnalyticsEventProperties => {
  const params = new URLSearchParams(search);
  const properties: AnalyticsEventProperties = {};
  for (const key of CAMPAIGN_QUERY_KEYS) {
    const normalized = params.get(key)?.trim().toLowerCase();
    if (normalized && SAFE_CAMPAIGN_TOKEN.test(normalized)) {
      properties[key] = normalized;
    }
  }
  return properties;
};

const cohortProperties = (cohort: number | undefined): AnalyticsEventProperties =>
  typeof cohort === 'number' && Number.isFinite(cohort) && cohort > 0
    ? { [JOIN_FUNNEL_PROPERTY_KEYS.COHORT]: cohort }
    : {};

const emit = (
  eventName: JoinFunnelEventName,
  buildProperties: () => AnalyticsEventProperties,
): void => {
  swallowSync(
    () => captureEvent(eventName, buildProperties()),
    '신청 퍼널 이벤트 오류는 신청 흐름을 막지 않는다',
  );
};

export interface JoinViewedInput {
  source: JoinViewSource;
  isLoggedIn: boolean;
  search?: string;
}

export const trackJoinViewed = ({ source, isLoggedIn, search = '' }: JoinViewedInput): void => {
  emit(JOIN_FUNNEL_EVENTS.JOIN_VIEWED, () => ({
    [JOIN_FUNNEL_PROPERTY_KEYS.SOURCE]: source,
    [JOIN_FUNNEL_PROPERTY_KEYS.IS_LOGGED_IN]: isLoggedIn,
    ...readCampaignProperties(search),
  }));
};

export interface JoinCtaClickedInput {
  cta: JoinCtaSource;
  isLoggedIn: boolean;
  cohort?: number;
  isMember?: boolean;
}

export const trackJoinCtaClicked = ({
  cta,
  isLoggedIn,
  cohort,
  isMember,
}: JoinCtaClickedInput): void => {
  emit(JOIN_FUNNEL_EVENTS.JOIN_CTA_CLICKED, () => ({
    [JOIN_FUNNEL_PROPERTY_KEYS.CTA]: cta,
    [JOIN_FUNNEL_PROPERTY_KEYS.IS_LOGGED_IN]: isLoggedIn,
    ...(isMember === undefined ? {} : { [JOIN_FUNNEL_PROPERTY_KEYS.IS_MEMBER]: isMember }),
    ...cohortProperties(cohort),
  }));
};

export const resolveSignupMethod = (provider: unknown): SignupMethod | undefined => {
  if (provider === SIGNUP_METHODS.GOOGLE) return SIGNUP_METHODS.GOOGLE;
  if (provider === SIGNUP_METHODS.EMAIL) return SIGNUP_METHODS.EMAIL;
  return undefined;
};

export const trackSignupCompleted = (method?: SignupMethod): void => {
  emit(JOIN_FUNNEL_EVENTS.SIGNUP_COMPLETED, (): AnalyticsEventProperties => {
    if (!method) return {};
    return { [JOIN_FUNNEL_PROPERTY_KEYS.SIGNUP_METHOD]: method };
  });
};

export interface JoinFormEventInput {
  isMember: boolean;
  cohort?: number;
}

export const trackJoinFormViewed = ({ isMember, cohort }: JoinFormEventInput): void => {
  emit(JOIN_FUNNEL_EVENTS.JOIN_FORM_VIEWED, () => ({
    [JOIN_FUNNEL_PROPERTY_KEYS.IS_MEMBER]: isMember,
    ...cohortProperties(cohort),
  }));
};

export const trackJoinSubmitted = ({ isMember, cohort }: JoinFormEventInput): void => {
  emit(JOIN_FUNNEL_EVENTS.JOIN_SUBMITTED, () => ({
    [JOIN_FUNNEL_PROPERTY_KEYS.IS_MEMBER]: isMember,
    ...cohortProperties(cohort),
  }));
};
