// commit 메시지의 `Mutation-Verified:` trailer를 읽고 단언 변경과 맞는지 본다. 순수 함수.
// 존재, 형식, 일관성만 본다. mutation test를 실제로 했는지와 그 질은 verifier가 본다.
// 규칙의 이유: docs/verification_system/legislation/test-quality.md
import { isTestFile } from '../pr-verification/classify.mjs';

export const TRAILER_KEY = 'Mutation-Verified';
export const SKIP_VALUE = 'skip(no assertion change)';

/** 새로 쓰거나 바꾼 줄에서 케이스(`it`/`test`)나 단언(`expect`, node:test의 `assert`)을 찾는다. `it.todo`는 약속만 적으므로 뺀다. */
const CASE_OR_ASSERTION = /\b(?:it|test)(?:\.(?:each|only|concurrent|skip))*\s*[(`]|\b(?:expect\s*[(.]|assert(?:\.\w+)?\s*\()/;

export const CLASSIFICATIONS = ['도달 안 함', '바꿔도 결과가 같음', '다른 테스트가 지킴', '아무도 안 지킴'];
const MUST_FIX_NOW = ['단언을 안 걸었음', '더블 데이터에 가려짐'];

export const PROBLEM = {
  MISSING: `단언이 바뀐 테스트 파일이 있는데 \`${TRAILER_KEY}:\` trailer가 없음`,
  BAD_FORMAT: `\`${TRAILER_KEY}:\` 형식이 \`killed N / survived M(분류)\` 또는 \`${SKIP_VALUE}\`가 아님`,
  SKIP_WITH_CHANGE: `단언이 바뀌었는데 \`${SKIP_VALUE}\`임`,
  NOTHING_TRIED: '`killed`와 `survived`가 모두 0임. 변이를 하나도 시도하지 않은 기록',
  NO_CLASSIFICATION: '`survived`가 있으면 괄호에 분류가 있어야 함',
  UNKNOWN_CLASSIFICATION: `분류는 ${CLASSIFICATIONS.join(', ')} 중 하나여야 함`,
  MUST_FIX: 'commit 전에 고쳐야 하는 놓침(단언을 안 걸었음, 더블 데이터에 가려짐)은 남길 수 없음',
  COUNT_MISMATCH: '분류별 개수의 합이 `survived`와 다름',
};

/** @param {Record<string, string[]>} addedLines 파일 경로 → 추가된 줄 */
export function assertionsChanged(addedLines) {
  return Object.entries(addedLines)
    .filter(([path]) => isTestFile(path))
    .some(([, lines]) => lines.some((line) => CASE_OR_ASSERTION.test(line)));
}

const TRAILER_LINE = /^[A-Za-z][\w-]*: /;

/**
 * 메시지 끝의 trailer 단락들에서 값을 읽는다. 줄이 모두 `Key: value`인 단락만 trailer 블록으로 보고,
 * `Co-Authored-By`가 별도 단락으로 붙어도 그 앞 단락까지 거슬러 올라간다. 없으면 null.
 * 주석 줄은 git이 지우므로 무시한다.
 */
export function readTrailer(message) {
  const lines = message.split(/\r?\n/).filter((line) => !line.startsWith('#'));
  const paragraphs = lines.join('\n').split(/\n\s*\n/).map((p) => p.split('\n').filter((l) => l.trim()));
  for (let i = paragraphs.length - 1; i >= 0; i--) {
    const block = paragraphs[i];
    if (!block.length) continue;
    if (!block.every((l) => TRAILER_LINE.test(l))) return null;
    const line = block.find((l) => l.startsWith(`${TRAILER_KEY}:`));
    if (line !== undefined) return line.slice(TRAILER_KEY.length + 1).trim();
  }
  return null;
}

const COUNTS = /^killed (\d+) \/ survived (\d+)(?:\((.+)\))?$/;

/** 분류 괄호 안을 `이름` 또는 `이름 N`을 쉼표로 이은 목록으로 읽는다. 단일 항목은 개수를 생략할 수 있다. */
function readClassifications(text, survived) {
  const items = text.split(',').map((item) => {
    const named = /^(.+?)(?:\s+(\d+))?$/.exec(item.trim());
    if (named === null) return { name: '', count: undefined };
    return { name: named[1], count: named[2] === undefined ? undefined : Number(named[2]) };
  });
  return items.map((item) => ({ ...item, count: item.count ?? (items.length === 1 ? survived : undefined) }));
}

/**
 * @returns {{ kind: 'skip' } | { kind: 'counts', killed: number, survived: number, uncovered: number } | { kind: 'invalid', problem: string }}
 */
export function parseTrailerValue(value) {
  if (value === SKIP_VALUE) return { kind: 'skip' };
  const match = COUNTS.exec(value);
  if (!match) return { kind: 'invalid', problem: PROBLEM.BAD_FORMAT };
  const killed = Number(match[1]);
  const survived = Number(match[2]);
  if (killed + survived === 0) return { kind: 'invalid', problem: PROBLEM.NOTHING_TRIED };
  if (survived === 0) return { kind: 'counts', killed, survived, uncovered: 0 };
  if (!match[3]) return { kind: 'invalid', problem: PROBLEM.NO_CLASSIFICATION };
  const items = readClassifications(match[3], survived);
  if (items.some((item) => MUST_FIX_NOW.includes(item.name))) return { kind: 'invalid', problem: PROBLEM.MUST_FIX };
  if (items.some((item) => !CLASSIFICATIONS.includes(item.name))) return { kind: 'invalid', problem: PROBLEM.UNKNOWN_CLASSIFICATION };
  if (items.some((item) => item.count === undefined) || items.reduce((sum, item) => sum + item.count, 0) !== survived) {
    return { kind: 'invalid', problem: PROBLEM.COUNT_MISMATCH };
  }
  const uncovered = items.filter((item) => item.name === '도달 안 함').reduce((sum, item) => sum + item.count, 0);
  return { kind: 'counts', killed, survived, uncovered };
}

/**
 * commit 하나의 메시지와 단언 변경 여부를 맞춰 본다.
 * 단언이 바뀌지 않은 commit은 trailer를 보지 않는다.
 * @returns {{ ok: true } | { ok: false, problem: string }}
 */
export function checkCommit({ message, changed }) {
  if (!changed) return { ok: true };
  const value = readTrailer(message);
  if (value === null) return { ok: false, problem: PROBLEM.MISSING };
  const parsed = parseTrailerValue(value);
  if (parsed.kind === 'invalid') return { ok: false, problem: parsed.problem };
  if (parsed.kind === 'skip') return { ok: false, problem: PROBLEM.SKIP_WITH_CHANGE };
  return { ok: true };
}
