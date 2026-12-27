import * as Sentry from '@sentry/react';
import { useCallback, useEffect, useState } from 'react';
import type { Defect } from '@/shared/model/Defect';
import type { EnvironmentFailure } from '@/shared/model/EnvironmentFailure';
import { classifyFailure } from '@/shared/model/failureKind';
import { inspectNewsletterLink, submitNewsletterLinkAction } from '@/user/external/newsletter.api';
import {
  type NewsletterLinkAction,
  type NewsletterLinkPurpose,
  type NewsletterLinkView,
  type NewsletterStatus,
  resolveInitialLinkView,
  resolveViewAfterAction,
} from '@/user/utils/newsletter';

export interface NewsletterLinkState {
  view: NewsletterLinkView;
  /** 링크를 열었을 때의 구독 상태. 이메일 확인 버튼 문구가 이걸로 정해진다. */
  status: NewsletterStatus;
  /** 이메일 확인 링크가 확인하려는 새 주소. */
  email: string | null;
  isSubmitting: boolean;
  /** 버튼을 눌렀지만 서버가 처리하지 못한 경우. 같은 화면에서 다시 누를 수 있다. */
  hasActionError: boolean;
  submit: (action: NewsletterLinkAction) => Promise<void>;
  /** 일시 장애 화면의 "다시 시도". 상태 확인부터 다시 한다. */
  reload: () => void;
}

/** 이 훅은 쿼리 캐시를 거치지 않아 전역 핸들러가 못 본다. 전역과 같은 기준(환경 실패는 경고)으로 직접 보고한다. */
function reportLinkFailure(failure: Defect | EnvironmentFailure) {
  Sentry.captureException(failure, {
    level: classifyFailure(failure) === 'environment' ? 'warning' : 'error',
    tags: { feature: 'newsletter-link' },
  });
}

/**
 * 메일 링크 페이지의 상태. 열 때는 상태만 읽고(GET), 버튼을 눌러야 서버가 바꾼다.
 * 링크의 용도와 맞지 않는 페이지(동의 링크로 수신 거부 페이지를 연 경우 등)는 잘못된 링크로 본다.
 */
export function useNewsletterLink(token: string | null, expectedPurpose: NewsletterLinkPurpose): NewsletterLinkState {
  const [view, setView] = useState<NewsletterLinkView>(token ? 'loading' : 'invalid');
  const [status, setStatus] = useState<NewsletterStatus>('none');
  const [email, setEmail] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasActionError, setHasActionError] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (!token) return setView('invalid');
    let cancelled = false;
    setView('loading');
    void inspectNewsletterLink(token).then((result) => {
      if (cancelled) return;
      if (result.kind === 'ok' && result.purpose === expectedPurpose) {
        setStatus(result.status);
        setEmail(result.email ?? null);
        setView(resolveInitialLinkView(expectedPurpose, result.status));
      } else if (result.kind === 'failed') {
        reportLinkFailure(result.failure);
        setView('retry');
      } else {
        setView('invalid');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [token, expectedPurpose, reloadCount]);

  const submit = useCallback(
    async (action: NewsletterLinkAction) => {
      if (!token || isSubmitting) return;
      setIsSubmitting(true);
      setHasActionError(false);
      const result = await submitNewsletterLinkAction(token, action);
      setIsSubmitting(false);
      if (result.kind === 'ok') setView(resolveViewAfterAction(action, result.status));
      else if (result.kind === 'invalid') setView('invalid');
      else if (result.kind === 'no_email') setView('no_email');
      else {
        reportLinkFailure(result.failure);
        setHasActionError(true);
      }
    },
    [token, isSubmitting],
  );

  const reload = useCallback(() => setReloadCount((n) => n + 1), []);

  return { view, status, email, isSubmitting, hasActionError, submit, reload };
}
