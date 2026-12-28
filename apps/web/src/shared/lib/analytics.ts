import type { CaptureResult, PostHog, PostHogConfig, Properties } from 'posthog-js';
import { swallowError, swallowSync } from '@/shared/utils/swallowError';

const DEFAULT_POSTHOG_HOST = 'https://eu.i.posthog.com';
const UUID_SEGMENT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_ID_SEGMENT = /^[0-9a-f]{32}$/i;

const DROPPED_KEYS = new Set([
  'title',
  '$title',
  '$referrer',
  '$referring_domain',
  '$session_entry_referrer',
  '$session_entry_referring_domain',
  '$initial_referrer',
  '$initial_referring_domain',
  '$host',
  '$session_entry_host',
]);

export type AnalyticsEventProperties = Record<string, string | number | boolean | null>;

interface AnalyticsEnv {
  PROD: boolean;
  VITE_POSTHOG_KEY?: string;
  VITE_POSTHOG_HOST?: string;
}

let activeClient: Pick<PostHog, 'capture'> | null = null;
let initStarted = false;

/**
 * 운영 빌드이고 PostHog key가 있을 때만 분석을 켠다.
 * 개발 서버, 테스트, e2e는 key가 없거나 PROD가 false라 이벤트를 보내지 않는다.
 */
export const isAnalyticsEnabled = (env: Pick<AnalyticsEnv, 'PROD' | 'VITE_POSTHOG_KEY'>): boolean =>
  env.PROD && Boolean(env.VITE_POSTHOG_KEY);

/**
 * URL이나 경로에서 쿼리·해시·origin을 지우고 경로만 남긴다.
 * 경로의 UUID 조각은 `:id`로 바꿔 사용자 ID나 글 ID가 속성에 실리지 않게 한다.
 */
export const sanitizePath = (value: string): string => {
  const withoutHash = value.split('#')[0] ?? '';
  const withoutQuery = withoutHash.split('?')[0] ?? '';
  const schemeIndex = withoutQuery.indexOf('://');
  let pathname = withoutQuery;
  if (schemeIndex !== -1) {
    const afterScheme = withoutQuery.slice(schemeIndex + 3);
    const pathStart = afterScheme.indexOf('/');
    pathname = pathStart === -1 ? '/' : afterScheme.slice(pathStart);
  } else if (!pathname.startsWith('/')) {
    pathname = `/${pathname}`;
  }
  return pathname
    .split('/')
    .map((segment) =>
      UUID_SEGMENT.test(segment) || HEX_ID_SEGMENT.test(segment) ? ':id' : segment,
    )
    .join('/');
};

const isDroppedKey = (key: string): boolean =>
  DROPPED_KEYS.has(key) || key.toLowerCase().endsWith('title');

const isUrlOrPathKey = (key: string): boolean =>
  /(^|[_$])(url|uri|href)$/i.test(key) || /path(name)?$/i.test(key);

/**
 * 이벤트 속성에서 제목, referrer, 호스트, 쿼리·사용자 ID가 든 URL을 걷어낸다.
 */
export const sanitizeAnalyticsProperties = (properties: Properties): Properties => {
  const sanitized: Properties = {};
  for (const [key, value] of Object.entries(properties)) {
    if (isDroppedKey(key)) continue;
    sanitized[key] = typeof value === 'string' && isUrlOrPathKey(key) ? sanitizePath(value) : value;
  }
  return sanitized;
};

const sanitizeCaptureResult = (result: CaptureResult): CaptureResult => {
  result.properties = sanitizeAnalyticsProperties(result.properties);
  return result;
};

const buildAnalyticsConfig = (
  env: Pick<AnalyticsEnv, 'VITE_POSTHOG_HOST'>,
): Partial<PostHogConfig> => ({
  api_host: env.VITE_POSTHOG_HOST || DEFAULT_POSTHOG_HOST,
  capture_pageview: 'history_change',
  capture_pageleave: false,
  autocapture: false,
  capture_heatmaps: false,
  capture_dead_clicks: false,
  capture_exceptions: false,
  disable_session_recording: true,
  disable_surveys: true,
  disable_external_dependency_loading: true,
  advanced_disable_flags: true,
  person_profiles: 'identified_only',
  before_send: sanitizeCaptureResult,
});

/**
 * main.tsx에서 한 번 호출한다. PostHog 모듈 로드나 초기화가 실패해도 앱은 계속 동작한다.
 */
export const initAnalytics = async (): Promise<void> => {
  const env = import.meta.env;
  if (initStarted || !isAnalyticsEnabled(env)) return;
  initStarted = true;

  const posthogModule = await swallowError(
    import('posthog-js'),
    'PostHog 로드 실패는 앱 동작과 화면 이동을 막지 않는다',
  );
  if (!posthogModule) return;

  const client = posthogModule.default;
  swallowSync(() => {
    client.init(env.VITE_POSTHOG_KEY ?? '', buildAnalyticsConfig(env));
    activeClient = client;
  }, 'PostHog 초기화 실패는 글쓰기와 로그인 흐름을 막지 않는다');
};

/**
 * PostHog가 준비되지 않았거나 전송이 실패해도 호출처로 예외를 던지지 않는 캡처 함수.
 */
export const captureEvent = (eventName: string, properties?: AnalyticsEventProperties): void => {
  swallowSync(() => {
    if (!activeClient) return;
    const safeProperties = properties ? sanitizeAnalyticsProperties(properties) : undefined;
    activeClient.capture(eventName, safeProperties);
  }, '분석 이벤트 전송 실패는 사용자 흐름을 막지 않는다');
};
