// unified diff 텍스트에서 파일별 변경 줄(추가된 줄과 같은 hunk의 맥락 줄)을 뽑는다. 순수 함수.
//
// 맥락 줄을 넣는 이유: OS API를 이미 쓰는 코드의 바로 옆을 고치는 변경(예: 파일 선택기에 `multiple`을
// 더함)은 API 호출 줄이 추가되지 않고 맥락으로만 보인다. 추가된 줄만 보면 그 변경을 놓친다.

/** git은 ASCII 밖 경로를 `"b/\355\225..."`처럼 따옴표와 8진수 이스케이프로 내보낸다. */
function unquotePath(raw) {
  if (!raw.startsWith('"')) return raw;
  const bytes = [];
  const inner = raw.slice(1, raw.lastIndexOf('"'));
  for (let i = 0; i < inner.length; i++) {
    const octal = /^\\([0-7]{3})/.exec(inner.slice(i));
    if (octal) { bytes.push(parseInt(octal[1], 8)); i += 3; continue; }
    const escaped = /^\\(["\\])/.exec(inner.slice(i));
    if (escaped) { bytes.push(escaped[1].charCodeAt(0)); i += 1; continue; }
    bytes.push(...Buffer.from(inner[i]));
  }
  return Buffer.from(bytes).toString('utf8');
}

function walkDiff(diffText, keepsLine) {
  const byFile = {};
  let current = null;
  let inHeader = false;
  for (const line of diffText.split('\n')) {
    if (line.startsWith('diff --git ')) { current = null; inHeader = true; continue; }
    // hunk 안의 `+++ x`는 `++ x`를 추가한 줄이다. 파일 헤더는 첫 `@@` 앞에서만 읽는다.
    if (inHeader && line.startsWith('+++ ')) {
      const target = unquotePath(line.slice(4).trim());
      current = target === '/dev/null' ? null : target.replace(/^b\//, '');
      if (current) byFile[current] ??= [];
      continue;
    }
    if (line.startsWith('@@')) { inHeader = false; continue; }
    if (!inHeader && current && keepsLine(line[0])) byFile[current].push(line.slice(1));
  }
  return byFile;
}

/**
 * @param {string} diffText `gh pr diff` 출력
 * @returns {Record<string, string[]>} 파일 경로 → 새 쪽 변경 줄(추가 줄과 맥락 줄, 앞의 한 글자 제거). 삭제된 파일은 없다.
 */
export const parseChangedLines = (diffText) => walkDiff(diffText, (mark) => mark === '+' || mark === ' ');

/** 파일 경로 → 추가된 줄만. 새로 쓰거나 바꾼 줄을 가를 때 쓴다. 맥락 줄은 바뀌지 않았으므로 뺀다. */
export const parseAddedLines = (diffText) => walkDiff(diffText, (mark) => mark === '+');
