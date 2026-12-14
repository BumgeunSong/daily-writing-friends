import { getSupabaseClient } from '@/shared/external/supabaseClient';
import { type OpenchatInfo, parseOpenchatRow } from '@/user/utils/openchat';

/** 카카오톡 오픈채팅 링크와 참여코드. 로그인하지 않았거나 값이 비어 있으면 null. */
export async function fetchKakaoOpenchat(): Promise<OpenchatInfo | null> {
  const { data, error } = await getSupabaseClient()
    .from('kakao_openchat')
    .select('link, join_code')
    .maybeSingle();
  if (error) throw error;
  return parseOpenchatRow(data);
}
