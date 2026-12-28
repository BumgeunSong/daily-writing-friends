// staged diff에서 단언이 새로 추가되거나 바뀐 `it`/`test` 블록을 찾는다.
import { ASSERTION } from '../pr-verification/test-evidence.mjs';

const TEST_CALLEES = new Set(['it', 'test']);
const TEST_FILE = /\.test\.[jt]sx?$/;

export const isTestFilePath = (path) => TEST_FILE.test(path);

/** `git diff -U0` 한 파일 분량에서 새 쪽 추가 줄 번호와 내용을 뽑는다. */
export function addedLinesOf(diffText) {
  const added = [];
  let line = 0;
  for (const text of diffText.split('\n')) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
    if (hunk) { line = Number(hunk[1]); continue; }
    if (text.startsWith('+') && !text.startsWith('+++')) { added.push({ line, text: text.slice(1) }); line += 1; }
  }
  return added;
}

/**
 * @param {{ ts: typeof import('typescript'), source: string, file: string, added: {line: number, text: string}[] }} input
 * @returns {{ file: string, name: string, startLine: number, endLine: number }[]} 추가된 줄 중 단언이 든 `it` 블록
 */
export function changedItBlocks({ ts, source, file, added }) {
  const assertionLines = added.filter(({ text }) => ASSERTION.test(text)).map(({ line }) => line);
  if (assertionLines.length === 0) return [];
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const blocks = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && isTestCall(ts, node)) {
      const start = sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      const end = sourceFile.getLineAndCharacterOfPosition(node.getEnd()).line + 1;
      if (assertionLines.some((line) => line >= start && line <= end)) {
        const [title] = node.arguments;
        blocks.push({ file, name: title && ts.isStringLiteralLike(title) ? title.text : '(이름 없음)', startLine: start, endLine: end });
      }
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return blocks;
}

function isTestCall(ts, node) {
  let root = node.expression;
  while (ts.isPropertyAccessExpression(root) || ts.isCallExpression(root)) root = root.expression;
  const hasCallback = node.arguments.some((arg) => ts.isArrowFunction(arg) || ts.isFunctionExpression(arg));
  return ts.isIdentifier(root) && TEST_CALLEES.has(root.text) && hasCallback;
}
