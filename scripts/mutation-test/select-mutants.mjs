// 새로 쓴 `it`이 실행하는 변이만 고르고, 결과를 killed, survived, uncovered로 나눈다. 순수 함수.
// 규칙의 이유: docs/verification_system/legislation/test-quality.md

/** Stryker는 테스트 시작 줄을 0-based로 보고한다. 소스 줄은 1-based다. */
const ZERO_BASED_TO_SOURCE_LINE = 1;
const KILLED_STATUSES = new Set(['Killed', 'Timeout', 'RuntimeError']);

const byLocation = (a, b) =>
  a.fileName.localeCompare(b.fileName) || a.location.start.line - b.location.start.line || a.location.start.column - b.location.start.column;

/** 새로 쓴 `it` 블록마다 그 `it`이 실행하는 테스트 id를 찾는다. */
function testIdsOf(block, tests) {
  return tests
    .filter((test) => test.fileName === block.file && test.line + ZERO_BASED_TO_SOURCE_LINE >= block.startLine && test.line + ZERO_BASED_TO_SOURCE_LINE <= block.endLine)
    .map((test) => test.id);
}

/** 정렬한 목록에서 같은 간격으로 `count`개를 뽑는다. */
function evenly(sorted, count) {
  return Array.from({ length: count }, (_, i) => sorted[Math.floor((i * sorted.length) / count)]);
}

/**
 * `cap`개를 뽑는다. 새 `it`마다 변이 하나는 반드시 넣고, 남은 자리는 같은 간격으로 채운다.
 * 같은 입력이면 같은 선택이다. 변이가 많은 `it`이 변이가 적은 `it`을 표본에서 밀어내면 안 되기 때문이다.
 */
function sample(sorted, changedIts, cap) {
  if (sorted.length <= cap) return sorted;
  const firstOfEachIt = changedIts.map((it) => sorted.find((mutant) => it.mutantIds.includes(mutant.id))).filter(Boolean);
  const guaranteed = new Set(firstOfEachIt.slice(0, cap));
  const rest = sorted.filter((mutant) => !guaranteed.has(mutant));
  const filler = evenly(rest, Math.min(rest.length, cap - guaranteed.size));
  return sorted.filter((mutant) => guaranteed.has(mutant) || filler.includes(mutant));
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
  return { changedIts, selected: sample(coveredMutants, changedIts, cap), coveredTotal: coveredMutants.length };
}

/**
 * `uncovered`는 변이한 줄을 하나도 실행하지 않은 새 `it`의 수다. `killed`와 `survived`는 변이의 수다.
 * @param {{ changedIts: {name: string, mutantIds: string[]}[], selectedIds: string[], results: {id: string, status: string}[] }} input
 */
export function classifyResults({ changedIts, selectedIds, results }) {
  const selected = new Set(selectedIds);
  const judged = results.filter((result) => selected.has(result.id));
  const survivors = judged.filter((result) => result.status === 'Survived');
  const uncoveredIts = changedIts.filter((it) => it.mutantIds.length === 0).map((it) => it.name);
  return {
    killed: judged.filter((result) => KILLED_STATUSES.has(result.status)).length,
    survived: survivors.length,
    undecided: selectedIds.length - judged.filter((result) => KILLED_STATUSES.has(result.status) || result.status === 'Survived').length,
    uncovered: uncoveredIts.length,
    survivors,
    uncoveredIts,
  };
}

/** 시험하기로 한 변이 중 결과를 받지 못했거나 죽지도 살지도 않은 것(`undecided`)이 있으면 통과가 아니다. */
export const isPassing = ({ survived, uncovered, undecided = 0 }) => survived === 0 && uncovered === 0 && undecided === 0;

export const formatCounts = ({ killed, survived, uncovered }) => `killed ${killed}, survived ${survived}, uncovered ${uncovered}`;
