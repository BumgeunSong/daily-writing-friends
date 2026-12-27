// unified diff 텍스트에서 파일별 변경 줄(추가된 줄과 같은 hunk의 맥락 줄)을 뽑는다. 순수 함수.
//
// 맥락 줄을 넣는 이유: OS API를 이미 쓰는 코드의 바로 옆을 고치는 변경(예: 파일 선택기에 `multiple`을
// 더함)은 API 호출 줄이 추가되지 않고 맥락으로만 보인다. 추가된 줄만 보면 그 변경을 놓친다.

/**
 * @param {string} diffText `gh pr diff` 출력
 * @returns {Record<string, string[]>} 파일 경로 → 새 쪽 변경 줄(추가 줄과 맥락 줄, 앞의 한 글자 제거). 삭제된 파일은 없다.
 */
export function parseChangedLines(diffText) {
  const byFile = {};
  let current = null;
  for (const line of diffText.split('\n')) {
    if (line.startsWith('diff --git ')) { current = null; continue; }
    if (line.startsWith('+++ ')) {
      const target = line.slice(4).trim();
      current = target === '/dev/null' ? null : target.replace(/^b\//, '');
      if (current) byFile[current] ??= [];
      continue;
    }
    if (current && (line.startsWith('+') || line.startsWith(' '))) byFile[current].push(line.slice(1));
  }
  return byFile;
}
