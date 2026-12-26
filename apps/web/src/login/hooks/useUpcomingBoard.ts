import type { UseQueryResult } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import type { Board } from "@/board/model/Board";
import * as boardUtils from '@/board/utils/boardUtils';
import { REMOTE_CONFIG_KEYS, CACHE_CONSTANTS } from '@/login/constants';
import { formatYearMonth, createBoardCacheKey, transformBoardWithId } from '@/login/utils/loginUtils';
import { useRemoteConfig } from '@/shared/hooks/useRemoteConfig';

/** 신청처럼 대기자 명단을 바꾸는 쓰기 뒤에 이 키를 무효화해 캐시된 명단을 새로 받는다. */
export const UPCOMING_BOARD_QUERY_KEY = ["upcomingBoard"] as const;

/**
 * 다가오는 보드 정보를 가져오는 훅
 * Supabase `app_config`에서 upcoming_board_id를 읽어와 해당 보드 정보를 조회합니다.
 * 조회 실패는 에러 상태로 드러나고, 보드가 없으면 data가 null입니다.
 * @returns UseQueryResult<Board | null> 쿼리 결과 (data 속성에 보드 정보 또는 null)
 */

export function useUpcomingBoard(): UseQueryResult<Board | null> {
    const { value: upcomingBoardId } = useRemoteConfig(REMOTE_CONFIG_KEYS.UPCOMING_BOARD_ID);
    const cacheKey = createBoardCacheKey(upcomingBoardId, formatYearMonth());

    return useQuery({
        queryKey: [...UPCOMING_BOARD_QUERY_KEY, cacheKey],
        queryFn: async () => {
            if (!upcomingBoardId) {
                return null;
            }
            const board = await boardUtils.fetchBoardByIdOrThrow(upcomingBoardId);
            return transformBoardWithId(board, upcomingBoardId);
        },
        enabled: !!upcomingBoardId,
        staleTime: CACHE_CONSTANTS.STALE_TIME,
        cacheTime: CACHE_CONSTANTS.CACHE_TIME,
        refetchOnWindowFocus: false,
        refetchOnMount: false,
        refetchOnReconnect: false,
    });
}