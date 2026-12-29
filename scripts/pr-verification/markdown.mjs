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
    const fence = /^ {0,3}(`{3,}|~{3,})([^\r]*)\r?$/.exec(line);
    if (!open) {
      if (fence && !(fence[1][0] === '`' && fence[2].includes('`'))) { open = fence[1]; return true; }
      return false;
    }
    if (fence && fence[1][0] === open[0] && fence[1].length >= open.length && !fence[2].trim()) open = null;
    return true;
  });
}

// 0번 칸에서 연 `<details>`만 접힌 블록이다. 코드 펜스 안은 제외한다.
// 목록·인용 안, 들여쓴 것, 문장 속, 표 셀에서 연 것은 걷지 않는다. 컨테이너가 끝나면 GitHub는 그 블록을 닫아
// 뒤 표 행이 보이는데, 판정기가 컨테이너 경계를 따라가지 못해 먼 `</details>`까지 걷으면 행이 사라진다.
// 모를 때는 더 읽는 쪽으로 기운다. 펜스도 같은 이유로 컨테이너 표시가 붙은 것은 인식하지 않는다.
const DETAILS_BLOCK = /^<details(?=[\s>/]|$)[\s\S]*?<\/details\s*>/gim;

/** `keepLines`면 걷은 블록을 같은 줄 수의 빈 줄로 바꿔 걷기 전후 줄 번호가 같다. */
export function stripDetails(s, keepLines = false) {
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
    out += s.slice(last, match.index) + (keepLines ? '\n'.repeat(match[0].split('\n').length - 1) : '');
    last = match.index + match[0].length;
  }
  return out + s.slice(last);
}
