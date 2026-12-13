export interface OpenchatInfo {
  link: string;
  joinCode: string;
}

export interface OpenchatRow {
  link: string | null;
  join_code: string | null;
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * 운영자가 대시보드에서 채운 행을 화면용 값으로 바꾼다.
 * 링크와 참여코드가 둘 다 유효할 때만 값을 돌려주고, 하나라도 비었거나 https 링크가 아니면 null이다.
 */
export function parseOpenchatRow(row: OpenchatRow | null | undefined): OpenchatInfo | null {
  const link = row?.link?.trim() ?? '';
  const joinCode = row?.join_code?.trim() ?? '';
  if (link === '' || joinCode === '') return null;
  if (!isHttpsUrl(link)) return null;
  return { link, joinCode };
}
