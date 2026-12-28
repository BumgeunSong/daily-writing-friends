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

export function stripDetails(s) {
  return s.replace(/<details[\s\S]*?<\/details>/gi, '');
}
