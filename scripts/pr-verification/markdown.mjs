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

// 줄 맨 앞(목록 표시와 인용 표시 뒤 포함)에서 연 블록만 접힌 블록이다.
// 문장 속 `<details>` 언급이나 표 셀에서 연 것까지 걷으면 그 뒤 표 행이 증적에서 사라진다.
const DETAILS_BLOCK = /(?<=^[ \t]*(?:[-*>][ \t]+)*)<details\b[\s\S]*?<\/details>/gim;

export function stripDetails(s) {
  return s.replace(DETAILS_BLOCK, '');
}
