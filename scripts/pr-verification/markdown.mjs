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

/**
 * 코드 펜스 안 줄인지 줄마다 표시한다. 여는 표시와 같은 문자로, 같거나 긴 길이로만 닫힌다.
 * 닫히지 않은 펜스는 끝까지 코드다.
 */
export function fencedLineFlags(lines) {
  let open = null;
  return lines.map((line) => {
    const fence = /^(?:[ \t]*>)* {0,3}(`{3,}|~{3,})([^\r]*)\r?$/.exec(line);
    if (!open) {
      if (fence && !(fence[1][0] === '`' && fence[2].includes('`'))) { open = fence[1]; return true; }
      return false;
    }
    if (fence && fence[1][0] === open[0] && fence[1].length >= open.length && !fence[2].trim()) open = null;
    return true;
  });
}

// 줄 맨 앞(들여쓰기 3칸 이하, 목록과 인용 표시 뒤 포함)에서 연 블록만 접힌 블록이다. 코드 펜스 안은 제외한다.
// 문장 속 `<details>` 언급이나 표 셀에서 연 것까지 걷으면 그 뒤 표 행이 증적에서 사라진다.
const DETAILS_BLOCK = /(?<=^ {0,3}(?:[-*>][ \t]+)*)<details\b[\s\S]*?<\/details>/gim;

export function stripDetails(s) {
  const lines = s.split('\n');
  const fenced = fencedLineFlags(lines);
  const lineStart = [];
  lines.reduce((n, l) => { lineStart.push(n); return n + l.length + 1; }, 0);
  const lineOf = (index) => lineStart.findLastIndex((start) => start <= index);
  let out = '';
  let last = 0;
  DETAILS_BLOCK.lastIndex = 0;
  for (let match = DETAILS_BLOCK.exec(s); match; match = DETAILS_BLOCK.exec(s)) {
    if (fenced[lineOf(match.index)]) { DETAILS_BLOCK.lastIndex = match.index + 1; continue; }
    out += s.slice(last, match.index);
    last = match.index + match[0].length;
  }
  return out + s.slice(last);
}
