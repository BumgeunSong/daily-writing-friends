import { useQuery } from '@tanstack/react-query';
import type React from 'react';
import { z } from 'zod';
import { Navigate } from '@/shared/navigation';

import { userBoardsQueryKey } from '@/board/utils/boardQueryKeys';
import { fetchBoardsWithUserPermissions } from '@/board/utils/boardUtils';
import { pickRecentBoard } from '@/board/utils/pickRecentBoard';
import { resolveRecentBoardRedirect } from '@/board/utils/recentBoardCache';
import StatusMessage from '@/shared/components/StatusMessage';
import { useAuth } from '@/shared/hooks/useAuth';
import { parseJson } from '@/shared/lib/parseJson';
import { SESSION_KEYS, STORAGE_KEYS, sessionStore, storage } from '@/shared/lib/storage';
import { parseStoredAuthUser } from '@/shared/utils/authUserParser';

const ViewingBoardSessionSchema = z.object({
  userId: z.string().uuid(),
  boardId: z.string().min(1),
});

function viewingBoardIdForCurrentUser(raw: string | null): string | null {
  const currentUser = parseStoredAuthUser(storage.get(STORAGE_KEYS.CURRENT_USER));
  if (!currentUser) return null;

  const viewingBoard = parseJson(raw, ViewingBoardSessionSchema);
  if (!viewingBoard) return null;

  return viewingBoard.userId === currentUser.uid ? viewingBoard.boardId : null;
}

const RETURNING_TO_VIEWING_BOARD_STATE = {
  restoreBoardScroll: true,
} as const;

const BOARD_LIST_PATH = '/boards/list';

/**
 * 기록만으로 갈 곳을 못 정했을 때 서버의 권한 게시판에서 고른다. 게시판 목록 페이지와
 * 같은 쿼리 키를 쓰므로 5분 안에는 네트워크 없이 캐시에서 답한다.
 * 조회에 실패하면 목록 페이지로 보내고, 에러 표시는 목록 페이지가 맡는다.
 */
const PickBoardFromServer: React.FC = () => {
  const { currentUser } = useAuth();
  const { data: boards, isLoading, isError } = useQuery(
    userBoardsQueryKey(currentUser?.uid),
    () => fetchBoardsWithUserPermissions(currentUser!.uid),
    { enabled: !!currentUser, staleTime: 1000 * 60 * 5, cacheTime: 1000 * 60 * 30 },
  );

  if (!currentUser) return <Navigate to={BOARD_LIST_PATH} />;
  if (isLoading) return <StatusMessage isLoading loadingMessage="게시판을 불러오는 중..." />;
  if (isError || !boards) return <Navigate to={BOARD_LIST_PATH} />;

  const picked = pickRecentBoard(boards, new Date());
  return <Navigate to={picked ? `/board/${picked.id}` : BOARD_LIST_PATH} />;
};

const RecentBoard: React.FC = () => {
  const viewingBoardId = viewingBoardIdForCurrentUser(sessionStore.get(SESSION_KEYS.VIEWING_BOARD_ID));
  const { to, clearStoredCache } = resolveRecentBoardRedirect(
    {
      viewingBoardId,
      storedCache: storage.get(STORAGE_KEYS.BOARD_ID),
    },
    new Date(),
  );

  if (clearStoredCache) storage.remove(STORAGE_KEYS.BOARD_ID);

  if (to === null) return <PickBoardFromServer />;

  const state = viewingBoardId ? RETURNING_TO_VIEWING_BOARD_STATE : undefined;
  return <Navigate to={to} state={state} />;
};

export default RecentBoard;
