import * as Sentry from '@sentry/react';
import { useEffect } from 'react';
import {
  createBrowserRouter,
  createRoutesFromChildren,
  matchRoutes,
  useLocation,
  useNavigationType,
} from 'react-router';
import { isIndexedDbConnectionError } from '@/shared/lib/queryErrorTracking';

// Configuration constants
const SENTRY_CONFIG = {
  DSN: 'https://8909fb2b0ca421e67d747c29dc427694@o4508460976635904.ingest.us.sentry.io/4508460981747712',
  TRACE_SAMPLE_RATE: Number(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE) || 1.0,
} as const;

const IGNORED_ERRORS = [
  // Browser extensions
  'chrome-extension://',
  'moz-extension://',
  // Common browser errors
  'ResizeObserver loop limit exceeded',
  'ResizeObserver loop completed with undelivered notifications',
  // Network errors that are expected
  'NetworkError',
  'Failed to fetch',
  // User-initiated cancellations
  'AbortError',
  // View transitions the browser aborts while the tab is hidden. Started inside
  // React Router's `viewTransition` navigation, so there is no call site of ours to handle it at.
  'Transition was aborted because of invalid state',
  'View transition was skipped because document visibility state is hidden',
  // Firestore internal errors (SDK issues we cannot control)
  'FIRESTORE (10.14.1) INTERNAL ASSERTION FAILED',
  'FIRESTORE INTERNAL ASSERTION FAILED',
] as const;

/**
 * Apply custom fingerprinting to group similar errors
 */
function applyCustomFingerprinting(event: Sentry.Event, error: Error): void {
  // Group iOS IndexedDB connection errors together
  // These are transient errors caused by iOS killing background connections
  if (isIndexedDbConnectionError(error)) {
    event.fingerprint = ['indexeddb', 'connection-lost'];
    event.level = 'warning';
    return;
  }

  // Group Firestore internal assertion errors
  if (error.message?.includes('FIRESTORE') && error.message?.includes('INTERNAL ASSERTION FAILED')) {
    event.fingerprint = ['firestore', 'internal-assertion'];
    event.level = 'warning';
    return;
  }

  // Group network timeout errors
  const isNetworkTimeout =
    error.message?.includes('timeout') ||
    error.message?.includes('Network request failed');

  if (isNetworkTimeout) {
    event.fingerprint = ['network', 'timeout'];
  }
}

/**
 * Remove sensitive data from error reports
 */
function sanitizeEvent(event: Sentry.Event): void {
  // Remove all cookie data
  if (event.request?.cookies) {
    delete event.request.cookies;
  }

  // Mask email local part while keeping domain for debugging
  if (event.user?.email) {
    const [, domain] = event.user.email.split('@');
    if (domain) {
      event.user.email = `***@${domain}`;
    }
  }
}

/**
 * Sentry 전송 여부. 개발 모드이거나 `VITE_SENTRY_DISABLED=true`로 빌드했으면 보내지 않는다.
 * 프로덕션 빌드를 로컬에서 서빙하는 QA 실행이 운영 Sentry에 이벤트를 쌓지 않게 하는 끄기 스위치다.
 */
export const isSentryEnabled = (env: { DEV: boolean; VITE_SENTRY_DISABLED?: string }): boolean =>
  !env.DEV && env.VITE_SENTRY_DISABLED !== 'true';

/**
 * 페이지로드와 내비게이션 트랜잭션 이름을 라우트 패턴(예: /board/:boardId)으로 남기는 통합.
 */
export const createRouterTracingIntegration = () =>
  Sentry.reactRouterV7BrowserTracingIntegration({
    useEffect,
    useLocation,
    useNavigationType,
    createRoutesFromChildren,
    matchRoutes,
    // Web Vitals (LCP/FCP/CLS) are captured by PerformanceObserver,
    // so fetch/XHR span instrumentation stays off to avoid critical-path cost.
    traceFetch: false,
    traceXHR: false,
  });

/**
 * Initialize Sentry with comprehensive error tracking configuration
 */
export const initSentry = (): void => {
  Sentry.init({
    dsn: SENTRY_CONFIG.DSN,
    // 개발 환경(로컬, dev 서버로 띄우는 e2e)의 결함은 로컬에서 바로 드러나므로 Sentry로 보내지 않는다.
    enabled: isSentryEnabled(import.meta.env),
    environment: 'production',
    release: import.meta.env.VITE_SENTRY_RELEASE || undefined,
    sendDefaultPii: true,
    integrations: [
      createRouterTracingIntegration(),
    ],
    tracesSampleRate: SENTRY_CONFIG.TRACE_SAMPLE_RATE,
    tracePropagationTargets: [
      'localhost',
      /^https:\/\/daily-writing-friends\.com\/api/,
      import.meta.env.VITE_SUPABASE_URL,
    ],
    ignoreErrors: [...IGNORED_ERRORS],

    beforeSend(event, hint) {
      const error = hint.originalException;
      if (error instanceof Error) {
        applyCustomFingerprinting(event, error);
      }

      sanitizeEvent(event);

      return event;
    },
  });
};

/**
 * Set user context for Sentry error tracking
 */
export const setSentryUser = (
  user: { uid: string; email?: string | null; displayName?: string | null } | null,
) => {
  if (user) {
    Sentry.setUser({
      id: user.uid,
      email: user.email || undefined,
      username: user.displayName || undefined,
    });
  } else {
    Sentry.setUser(null);
  }
};

/**
 * Add breadcrumb for user actions
 */
export const addSentryBreadcrumb = (
  message: string,
  category: string,
  data?: Record<string, unknown>,
  level: Sentry.SeverityLevel = 'info',
) => {
  Sentry.addBreadcrumb({
    message,
    category,
    level,
    data,
    timestamp: Date.now() / 1000,
  });
};

/**
 * Set context for current feature/page
 */
export const setSentryContext = (key: string, context: Record<string, unknown>) => {
  Sentry.setContext(key, context);
};

/**
 * Set tags for filtering and searching
 */
export const setSentryTags = (tags: Record<string, string>) => {
  Sentry.setTags(tags);
};

/**
 * 통합이 만들어진 뒤에야 래퍼가 동작하므로, 래핑은 호출 시점까지 미룬다.
 * 모듈 로드 시점에 감싸면 initSentry 전이라 래퍼가 원본 함수를 그대로 돌려준다.
 * 페이지로드 이름도 router 생성 시점에 바뀌므로 main이 instrument를 router보다 먼저 import한다.
 */
export const sentryCreateBrowserRouter: typeof createBrowserRouter = (routes, opts) =>
  Sentry.wrapCreateBrowserRouterV7(createBrowserRouter)(routes, opts);

