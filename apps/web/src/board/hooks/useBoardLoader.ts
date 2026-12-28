import * as Sentry from '@sentry/react';
import type { LoaderFunctionArgs } from 'react-router-dom';
import {
  buildAccessDenialResponse,
  checkBoardAccess,
  isUnknownLoaderError,
} from '@/post/utils/postLoaderAccess';
import { queryClient } from '@/shared/lib/queryClient';
import { getCurrentUser } from '@/shared/utils/authUtils';
import { fetchUser } from '@/user/external/user.api';
import { userQueryKey } from '@/user/utils/userQueryKeys';
import { startBoardPagePrefetch } from '../utils/boardPagePrefetch';
import {
  buildMissingBoardIdResponse,
  buildSignedOutRedirect,
  isRedirectResponse,
  mapBoardLoaderError,
  rememberBoardReturnPath,
} from '../utils/boardLoaderAccess';

export async function boardLoader({ params }: LoaderFunctionArgs) {
  const { boardId } = params;
  if (!boardId) throw buildMissingBoardIdResponse();

  try {
    return await Sentry.startSpan(
      { name: 'boardLoader', op: 'route.loader', attributes: { boardId } },
      async () => {
        const user = await Sentry.startSpan({ name: 'getCurrentUser', op: 'auth' }, () =>
          getCurrentUser(),
        );
        // No session means no identity to check membership against; falling
        // through would render the board to an unverified visitor.
        if (!user) {
          rememberBoardReturnPath(boardId);
          throw buildSignedOutRedirect();
        }

        // 접근 검사와 같은 시각에 피드 요청을 시작한다. 결과는 검사를 통과한 뒤에만 캐시에 연결한다.
        const prefetch = startBoardPagePrefetch(queryClient, boardId, user.uid);

        const userData = await Sentry.startSpan({ name: 'fetchUser', op: 'db.query' }, () =>
          queryClient.ensureQueryData({
            queryKey: userQueryKey(user.uid),
            queryFn: () => fetchUser(user.uid),
          }),
        );

        const denial = checkBoardAccess(userData, boardId);
        if (denial) {
          prefetch.discard();
          throw buildAccessDenialResponse(denial);
        }
        prefetch.commit();

        return { boardId };
      },
    );
  } catch (error) {
    if (isRedirectResponse(error)) throw error;

    if (isUnknownLoaderError(error)) {
      Sentry.captureException(error, { tags: { surface: 'boardLoader' } });
    }
    console.error('Failed to validate board access:', error);
    throw mapBoardLoaderError(error);
  }
}
