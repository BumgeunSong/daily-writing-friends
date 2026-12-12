import { useEffect, useState } from 'react';
import {
  fetchConsentRequest,
  fetchIsBoardMember,
  type ConsentRequest,
} from '@/login/external/oauthConsent';
import { leaveTo } from '@/login/utils/oauthConsent';

export type ConsentRequestState =
  | { status: 'loading' }
  | { status: 'ready'; request: ConsentRequest; isMember: boolean }
  | { status: 'error'; message: string };

const MISSING_ID_MESSAGE = '승인 요청 정보가 없어요. 연결하려던 앱에서 다시 시도해 주세요.';

/** 승인 요청 내용과 로그인 계정의 매글프 참여 여부를 불러온다. 이미 동의한 요청은 바로 돌려보낸다. */
export function useConsentRequest(authorizationId: string | null, userId: string | undefined) {
  const [state, setState] = useState<ConsentRequestState>({ status: 'loading' });

  useEffect(() => {
    if (!authorizationId) {
      setState({ status: 'error', message: MISSING_ID_MESSAGE });
      return;
    }
    if (!userId) return;

    let cancelled = false;
    const load = async () => {
      try {
        const lookup = await fetchConsentRequest(authorizationId);
        if (cancelled) return;
        if (lookup.kind === 'redirect') {
          leaveTo(lookup.url);
          return;
        }
        const isMember = await fetchIsBoardMember(userId);
        if (!cancelled) setState({ status: 'ready', request: lookup.request, isMember });
      } catch (error) {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : '승인 요청을 불러오지 못했어요.';
        setState({ status: 'error', message });
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [authorizationId, userId]);

  return state;
}
