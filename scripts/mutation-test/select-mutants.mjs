// 새로 쓴 `it`이 실행하는 변이만 고르고, 결과를 killed, survived, uncovered로 나눈다. 순수 함수.
// 규칙의 이유: docs/verification_system/legislation/test-quality.md

/** Stryker는 테스트 시작 줄을 0-based로 보고한다. 소스 줄은 1-based다. */
const ZERO_BASED_TO_SOURCE_LINE = 1;
const KILLED_STATUSES = new Set(['Killed', 'Timeout', 'RuntimeError']);

const byLocation = (a, b) =>
  a.fileName.localeCompare(b.fileName) || a.location.start.line - b.location.start.line || a.location.start.column - b.location.start.column;

const sameFile = (a, b) => a === b;

/** 새로 쓴 `it` 블록마다 그 `it`이 실행하는 테스트 id를 찾는다. */
function testIdsOf(block, tests) {
  return tests
    .filter((test) => sameFile(test.fileName, block.file) && test.line + ZERO_BASED_TO_SOURCE_LINE >= block.startLine && test.line + ZERO_BASED_TO_SOURCE_LINE <= block.endLine)
    .map((test) => test.id);
}

/** 정렬한 목록에서 같은 간격으로 `cap`개를 뽑는다. 같은 입력이면 같은 선택이다. */
function sample(sorted, cap) {
  if (sorted.length <= cap) return sorted;
  return Array.from({ length: cap }, (_, i) => sorted[Math.floor((i * sorted.length) / cap)]);
}

/**
 * @param {{ tests: {id: string, fileName: string, line: number}[], mutants: {id: string, fileName: string, coveredBy: string[], location: {start: {line: number, column: number}}}[], blocks: {file: string, name: string, startLine: number, endLine: number}[], cap: number }} input
 * @returns {{ changedIts: {name: string, file: string, testIds: string[], mutantIds: string[]}[], selected: object[], coveredTotal: number }}
 */
export function selectMutants({ tests, mutants, blocks, cap }) {
  const changedIts = blocks.map((block) => {
    const testIds = testIdsOf(block, tests);
    const mutantIds = mutants.filter((mutant) => mutant.coveredBy.some((id) => testIds.includes(id))).map((mutant) => mutant.id);
    return { name: block.name, file: block.file, testIds, mutantIds };
  });
  const covered = new Set(changedIts.flatMap((it) => it.mutantIds));
  const coveredMutants = mutants.filter((mutant) => covered.has(mutant.id)).sort(byLocation);
  return { changedIts, selected: sample(coveredMutants, cap), coveredTotal: coveredMutants.length };
}

/**
 * `uncovered`는 변이한 줄을 하나도 실행하지 않은 새 `it`의 수다. `killed`와 `survived`는 변이의 수다.
 * @param {{ changedIts: {name: string, mutantIds: string[]}[], selectedIds: string[], results: {id: string, status: string}[] }} input
 */
export function classifyResults({ changedIts, selectedIds, results }) {
  const selected = new Set(selectedIds);
  const judged = results.filter((result) => selected.has(result.id));
  const survivors = judged.filter((result) => result.status === 'Survived');
  return {
    killed: judged.filter((result) => KILLED_STATUSES.has(result.status)).length,
    survived: survivors.length,
    uncovered: changedIts.filter((it) => it.mutantIds.length === 0).length,
    survivors,
    uncoveredIts: changedIts.filter((it) => it.mutantIds.length === 0).map((it) => it.name),
  };
}

export const isPassing = ({ survived, uncovered }) => survived === 0 && uncovered === 0;

export const formatCounts = ({ killed, survived, uncovered }) => `killed ${killed}, survived ${survived}, uncovered ${uncovered}`;
