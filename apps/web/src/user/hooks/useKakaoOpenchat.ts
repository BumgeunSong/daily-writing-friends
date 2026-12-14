import { useQuery } from '@tanstack/react-query';
import { fetchKakaoOpenchat } from '@/user/external/openchat.api';
import type { OpenchatInfo } from '@/user/utils/openchat';

/** 값이 비어 있으면 `data`가 null이다. 로그인한 사용자만 값을 읽을 수 있다. */
export function useKakaoOpenchat(enabled: boolean) {
  return useQuery<OpenchatInfo | null>(['kakaoOpenchat'], fetchKakaoOpenchat, {
    enabled,
    staleTime: 1000 * 60 * 5,
  });
}
