// 증적 섹션 파서들이 함께 쓰는 마크다운 표와 SHA 도구. 순수 함수.
export const clean = (s) => s.replace(/`/g, '').trim();

export function splitRow(line) {
  const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return inner.split(/(?<!\\)\|/).map((c) => c.trim());
}

export function shaMatchesHead(sha, head) {
  const s = sha.toLowerCase();
  return /^[0-9a-f]{7,40}$/.test(s) && head.toLowerCase().startsWith(s);
}

const DETAILS_BLOCK = /<details\b[\s\S]*?<\/details>/gi;

// 표 행 셀 안 한 줄 details까지 걷으면 증적 칸이 비어 버리므로 그 경우만 남긴다.
export function stripDetails(s) {
  let out = '';
  let last = 0;
  for (const match of s.matchAll(DETAILS_BLOCK)) {
    const lineStart = s.lastIndexOf('\n', match.index) + 1;
    const inTableCell = s.slice(lineStart, match.index).trimStart().startsWith('|');
    if (inTableCell && !match[0].includes('\n')) continue;
    out += s.slice(last, match.index);
    last = match.index + match[0].length;
  }
  return out + s.slice(last);
}
