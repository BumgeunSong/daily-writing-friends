import { z } from 'zod';
import { captureEvent, type AnalyticsEventProperties } from '@/shared/lib/analytics';
import { isAuthError } from '@/shared/auth/authErrors';
import { parseJson } from '@/shared/lib/parseJson';
import { storage } from '@/shared/lib/storage';
import { swallowSync } from '@/shared/utils/swallowError';

export const JOIN_FUNNEL_EVENTS = {
  JOIN_VIEWED: 'join_viewed',
  JOIN_CTA_CLICKED: 'join_cta_clicked',
  SIGNUP_COMPLETED: 'signup_completed',
  JOIN_FORM_VIEWED: 'join_form_viewed',
  JOIN_SUBMITTED: 'join_submitted',
  LOGIN_STARTED: 'login_started',
  LOGIN_FAILED: 'login_failed',
} as const;

export type JoinFunnelEventName = (typeof JOIN_FUNNEL_EVENTS)[keyof typeof JOIN_FUNNEL_EVENTS];

export const JOIN_FUNNEL_PROPERTY_KEYS = {
  SOURCE: 'source',
  CTA: 'cta',
  IS_LOGGED_IN: 'is_logged_in',
  IS_MEMBER: 'is_member',
  COHORT: 'cohort',
  SIGNUP_METHOD: 'signup_method',
  METHOD: 'method',
  REASON: 'reason',
  ENTRY_SOURCE: 'entry_source',
  ENTRY_CTA: 'entry_cta',
  UTM_SOURCE: 'utm_source',
  UTM_MEDIUM: 'utm_medium',
  UTM_CAMPAIGN: 'utm_campaign',
} as const;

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

export const LOGIN_METHODS = {
  EMAIL: 'email',
  GOOGLE: 'google',
} as const;

export type LoginMethod = (typeof LOGIN_METHODS)[keyof typeof LOGIN_METHODS];

export const LOGIN_FAILURE_REASONS = {
  OAUTH_ERROR: 'oauth_error',
  OTP_INVALID: 'otp_invalid',
  INVALID_CREDENTIALS: 'invalid_credentials',
  NETWORK: 'network',
  UNKNOWN: 'unknown',
} as const;

export type LoginFailureReason = (typeof LOGIN_FAILURE_REASONS)[keyof typeof LOGIN_FAILURE_REASONS];

export const JOIN_FUNNEL_ENTRY_STORAGE_KEY = 'joinFunnelEntry';
const JOIN_FUNNEL_ENTRY_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const CAMPAIGN_QUERY_KEYS = [
  JOIN_FUNNEL_PROPERTY_KEYS.UTM_SOURCE,
  JOIN_FUNNEL_PROPERTY_KEYS.UTM_MEDIUM,
  JOIN_FUNNEL_PROPERTY_KEYS.UTM_CAMPAIGN,
] as const;

const SAFE_CAMPAIGN_TOKEN = /^[a-z0-9][a-z0-9_-]{0,31}$/;

const joinFunnelEntrySchema = z.object({
  [JOIN_FUNNEL_PROPERTY_KEYS.ENTRY_SOURCE]: z
    .enum([JOIN_VIEW_SOURCES.JOIN, JOIN_VIEW_SOURCES.PREVIEW])
    .optional(),
  [JOIN_FUNNEL_PROPERTY_KEYS.ENTRY_CTA]: z
    .enum([
      JOIN_CTA_SOURCES.JOIN_INTRO,
      JOIN_CTA_SOURCES.PREVIEW_JOIN,
      JOIN_CTA_SOURCES.SETTINGS_NEXT_COHORT,
    ])
    .optional(),
  [JOIN_FUNNEL_PROPERTY_KEYS.UTM_SOURCE]: z.string().regex(SAFE_CAMPAIGN_TOKEN).optional(),
  [JOIN_FUNNEL_PROPERTY_KEYS.UTM_MEDIUM]: z.string().regex(SAFE_CAMPAIGN_TOKEN).optional(),
  [JOIN_FUNNEL_PROPERTY_KEYS.UTM_CAMPAIGN]: z.string().regex(SAFE_CAMPAIGN_TOKEN).optional(),
  saved_at: z.number().finite(),
});

type JoinFunnelEntry = z.infer<typeof joinFunnelEntrySchema>;

const readJoinFunnelEntry = (): JoinFunnelEntry | undefined =>
  swallowSync(() => {
    const entry = parseJson(storage.get(JOIN_FUNNEL_ENTRY_STORAGE_KEY), joinFunnelEntrySchema);
    if (!entry) return undefined;
    if (Date.now() - entry.saved_at > JOIN_FUNNEL_ENTRY_TTL_MS) {
      storage.remove(JOIN_FUNNEL_ENTRY_STORAGE_KEY);
      return undefined;
    }
    return entry;
  }, '진입 경로 저장소 읽기 실패는 신청과 로그인 흐름을 막지 않는다');

const writeJoinFunnelEntry = (entry: JoinFunnelEntry): void => {
  swallowSync(
    () => storage.set(JOIN_FUNNEL_ENTRY_STORAGE_KEY, JSON.stringify(entry)),
    '진입 경로 저장 실패는 신청과 로그인 흐름을 막지 않는다',
  );
};

const campaignFields = (search: string): Partial<JoinFunnelEntry> => {
  const properties = readCampaignProperties(search);
  const fields: Partial<JoinFunnelEntry> = {};
  for (const key of CAMPAIGN_QUERY_KEYS) {
    const value = properties[key];
    if (typeof value === 'string') fields[key] = value;
  }
  return fields;
};

const recordJoinEntryViewed = (source: JoinViewSource, search: string): void => {
  const existing = readJoinFunnelEntry();
  if (existing?.[JOIN_FUNNEL_PROPERTY_KEYS.ENTRY_SOURCE]) return;
  writeJoinFunnelEntry({
    ...(existing ? {} : campaignFields(search)),
    ...existing,
    [JOIN_FUNNEL_PROPERTY_KEYS.ENTRY_SOURCE]: source,
    saved_at: existing?.saved_at ?? Date.now(),
  });
};

export const recordFirstVisitCampaign = (search: string): void => {
  if (readJoinFunnelEntry()) return;
  const campaign = campaignFields(search);
  if (Object.keys(campaign).length === 0) return;
  writeJoinFunnelEntry({ ...campaign, saved_at: Date.now() });
};

const recordJoinEntryCta = (cta: JoinCtaSource): void => {
  const existing = readJoinFunnelEntry();
  writeJoinFunnelEntry({
    ...existing,
    [JOIN_FUNNEL_PROPERTY_KEYS.ENTRY_CTA]: cta,
    saved_at: existing?.saved_at ?? Date.now(),
  });
};

const joinEntryProperties = (): AnalyticsEventProperties => {
  const entry = readJoinFunnelEntry();
  if (!entry) return {};
  const properties: AnalyticsEventProperties = {};
  const keys = [
    JOIN_FUNNEL_PROPERTY_KEYS.ENTRY_SOURCE,
    JOIN_FUNNEL_PROPERTY_KEYS.ENTRY_CTA,
    JOIN_FUNNEL_PROPERTY_KEYS.UTM_SOURCE,
    JOIN_FUNNEL_PROPERTY_KEYS.UTM_MEDIUM,
    JOIN_FUNNEL_PROPERTY_KEYS.UTM_CAMPAIGN,
  ] as const;
  for (const key of keys) {
    const value = entry[key];
    if (value !== undefined) properties[key] = value;
  }
  return properties;
};

export const clearJoinFunnelEntry = (): void => {
  storage.remove(JOIN_FUNNEL_ENTRY_STORAGE_KEY);
};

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
  recordJoinEntryViewed(source, search);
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
  recordJoinEntryCta(cta);
  emit(JOIN_FUNNEL_EVENTS.JOIN_CTA_CLICKED, () => ({
    [JOIN_FUNNEL_PROPERTY_KEYS.CTA]: cta,
    [JOIN_FUNNEL_PROPERTY_KEYS.IS_LOGGED_IN]: isLoggedIn,
    ...(isMember === undefined ? {} : { [JOIN_FUNNEL_PROPERTY_KEYS.IS_MEMBER]: isMember }),
    ...cohortProperties(cohort),
  }));
};

export interface LoginStartedInput {
  method: LoginMethod;
  isMember?: boolean;
}

export const trackLoginStarted = ({ method, isMember }: LoginStartedInput): void => {
  emit(JOIN_FUNNEL_EVENTS.LOGIN_STARTED, () => ({
    [JOIN_FUNNEL_PROPERTY_KEYS.METHOD]: method,
    ...(isMember === undefined ? {} : { [JOIN_FUNNEL_PROPERTY_KEYS.IS_MEMBER]: isMember }),
  }));
};

export interface LoginFailedInput {
  method: LoginMethod;
  reason: LoginFailureReason;
}

export const trackLoginFailed = ({ method, reason }: LoginFailedInput): void => {
  emit(JOIN_FUNNEL_EVENTS.LOGIN_FAILED, () => ({
    [JOIN_FUNNEL_PROPERTY_KEYS.METHOD]: method,
    [JOIN_FUNNEL_PROPERTY_KEYS.REASON]: reason,
  }));
};

const NETWORK_FAILURE_PATTERN =
  /failed to fetch|load failed|networkerror|network request failed|network failure/i;
const INVALID_CREDENTIALS_PATTERN = /invalid login credentials/i;

const errorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }
  return '';
};

export const toLoginFailureReason = (
  error: unknown,
  fallback: LoginFailureReason = LOGIN_FAILURE_REASONS.UNKNOWN,
): LoginFailureReason => {
  const message = errorMessage(error);
  if (NETWORK_FAILURE_PATTERN.test(message)) return LOGIN_FAILURE_REASONS.NETWORK;
  if (INVALID_CREDENTIALS_PATTERN.test(message)) return LOGIN_FAILURE_REASONS.INVALID_CREDENTIALS;
  if (isAuthError(error, 'invalid_or_expired')) return LOGIN_FAILURE_REASONS.OTP_INVALID;
  return fallback;
};

export const resolveSignupMethod = (provider: unknown): SignupMethod | undefined => {
  if (provider === SIGNUP_METHODS.GOOGLE) return SIGNUP_METHODS.GOOGLE;
  if (provider === SIGNUP_METHODS.EMAIL) return SIGNUP_METHODS.EMAIL;
  return undefined;
};

export const trackSignupCompleted = (method?: SignupMethod): void => {
  emit(
    JOIN_FUNNEL_EVENTS.SIGNUP_COMPLETED,
    (): AnalyticsEventProperties => ({
      ...(method ? { [JOIN_FUNNEL_PROPERTY_KEYS.SIGNUP_METHOD]: method } : {}),
      ...joinEntryProperties(),
    }),
  );
};

export interface JoinFormEventInput {
  isMember: boolean;
  cohort?: number;
}

export const trackJoinFormViewed = ({ isMember, cohort }: JoinFormEventInput): void => {
  emit(JOIN_FUNNEL_EVENTS.JOIN_FORM_VIEWED, () => ({
    [JOIN_FUNNEL_PROPERTY_KEYS.IS_MEMBER]: isMember,
    ...cohortProperties(cohort),
    ...joinEntryProperties(),
  }));
};

export const trackJoinSubmitted = ({ isMember, cohort }: JoinFormEventInput): void => {
  emit(JOIN_FUNNEL_EVENTS.JOIN_SUBMITTED, () => ({
    [JOIN_FUNNEL_PROPERTY_KEYS.IS_MEMBER]: isMember,
    ...cohortProperties(cohort),
    ...joinEntryProperties(),
  }));
};
