import { useCallback, useEffect, useState } from 'react';
import { inspectNewsletterLink, submitNewsletterLinkAction } from '@/user/external/newsletter.api';
import {
  type NewsletterLinkAction,
  type NewsletterLinkPurpose,
  type NewsletterLinkView,
  resolveInitialLinkView,
  resolveViewAfterAction,
} from '@/user/utils/newsletter';

export interface NewsletterLinkState {
  view: NewsletterLinkView;
  isSubmitting: boolean;
  /** 버튼을 눌렀지만 서버가 처리하지 못한 경우. 같은 화면에서 다시 누를 수 있다. */
  hasActionError: boolean;
  submit: (action: NewsletterLinkAction) => Promise<void>;
}

/**
 * 메일 링크 페이지의 상태. 열 때는 상태만 읽고(GET), 버튼을 눌러야 서버가 바꾼다.
 * 링크의 용도와 맞지 않는 페이지(동의 링크로 수신 거부 페이지를 연 경우 등)는 잘못된 링크로 본다.
 */
export function useNewsletterLink(token: string | null, expectedPurpose: NewsletterLinkPurpose): NewsletterLinkState {
  const [view, setView] = useState<NewsletterLinkView>(token ? 'loading' : 'invalid');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasActionError, setHasActionError] = useState(false);

  useEffect(() => {
    if (!token) {
      setView('invalid');
      return;
    }
    let cancelled = false;
    setView('loading');
    void inspectNewsletterLink(token).then((result) => {
      if (cancelled) return;
      if (result.kind === 'ok' && result.purpose === expectedPurpose) {
        setView(resolveInitialLinkView(expectedPurpose, result.status));
      } else {
        // 일시 장애도 링크를 열 수 없는 화면으로 보낸다. 새로고침하면 다시 시도된다.
        setView('invalid');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [token, expectedPurpose]);

  const submit = useCallback(
    async (action: NewsletterLinkAction) => {
      if (!token || isSubmitting) return;
      setIsSubmitting(true);
      setHasActionError(false);
      const result = await submitNewsletterLinkAction(token, action);
      setIsSubmitting(false);
      if (result.kind === 'ok') setView(resolveViewAfterAction(action, result.status));
      else if (result.kind === 'invalid') setView('invalid');
      else setHasActionError(true);
    },
    [token, isSubmitting],
  );

  return { view, isSubmitting, hasActionError, submit };
}
