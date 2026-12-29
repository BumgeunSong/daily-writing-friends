// 테스트 영역 법의 증적 행(mutation test 기록, 호출 단언 사유)을 섀도로 판정한다.
// 증적의 존재와 형식만 본다. 변이가 단언을 제대로 겨눴는지, 사유가 타당한지는 verifier가 본다.
// 규칙의 이유: docs/verification_system/legislation/test-quality.md
import { isTestFile } from './classify.mjs';

export const MUTATION_KIND = 'mutation test';
export const CALL_ASSERTION_KIND = '호출 단언 사유';
export const MUTATION_STATES = ['killed', 'survived', 'uncovered'];

export const SHADOW_FINDING = {
  NO_MUTATION_ROW: '새로 쓰거나 바꾼 단언이 있는데 `mutation test` 행이 없음 (결과 `통과`와 증적 `killed N, survived N, uncovered N`, 변경이 없으면 `해당 없음`과 사유)',
  BAD_MUTATION_EVIDENCE: '`mutation test` 행의 증적에 `killed N, survived N, uncovered N` 세 상태의 개수가 모두 있어야 함',
  NO_CALL_REASON_ROW: '호출 단언이 있는데 `호출 단언 사유` 행이 없음 (사용자가 관찰할 수 없는 이유 한 줄, 변경이 없으면 `해당 없음`과 사유)',
};

export const ASSERTION = /\bexpect\s*[(.]/;
const CALL_ASSERTION = /\.\s*(?:toHaveBeenCalled(?:Times|Once|ExactlyOnceWith|With)?|toHaveBeenLastCalledWith|toHaveBeenNthCalledWith|toBeCalled(?:Times|With)?)\b/;
const SATISFYING_RESULTS = new Set(['통과', '해당 없음']);
const squash = (text) => text.replace(/\s/g, '');

/** 테스트 파일의 추가된 줄에서 단언을 새로 썼는지, 호출 단언이 있는지 본다. */
export function readTestChanges(addedLines) {
  const lines = Object.entries(addedLines).filter(([path]) => isTestFile(path)).flatMap(([, added]) => added);
  return { assertionsChanged: lines.some((l) => ASSERTION.test(l)), callAssertions: lines.some((l) => CALL_ASSERTION.test(l)) };
}

const rowsOfKind = (rows, kind) => rows.filter((r) => squash(r.kind) === squash(kind));
const hasSatisfyingRow = (rows) => rows.some((r) => SATISFYING_RESULTS.has(r.result));
const hasAllStates = (evidence) => MUTATION_STATES.every((state) => new RegExp(`\\b${state}\\s*\\d+`, 'i').test(evidence));

/**
 * @param {{ addedLines: Record<string, string[]> | undefined, rows: { kind: string, result: string, evidence: string }[] }} input
 * @returns {{ checked: boolean, findings: { kind: string, message: string }[] }}
 *   addedLines가 없으면 diff를 받지 못한 것이라 판정하지 않는다.
 */
export function judgeTestEvidence({ addedLines, rows }) {
  if (addedLines === undefined) return { checked: false, findings: [] };
  const { assertionsChanged, callAssertions } = readTestChanges(addedLines);
  const findings = [];
  const add = (kind, message) => findings.push({ kind, message });

  const mutationRows = rowsOfKind(rows, MUTATION_KIND);
  if (assertionsChanged && !hasSatisfyingRow(mutationRows)) add(MUTATION_KIND, SHADOW_FINDING.NO_MUTATION_ROW);
  for (const row of mutationRows) {
    if (row.result === '통과' && !hasAllStates(row.evidence)) add(MUTATION_KIND, SHADOW_FINDING.BAD_MUTATION_EVIDENCE);
  }
  if (callAssertions && !hasSatisfyingRow(rowsOfKind(rows, CALL_ASSERTION_KIND))) add(CALL_ASSERTION_KIND, SHADOW_FINDING.NO_CALL_REASON_ROW);
  return { checked: true, findings };
}
