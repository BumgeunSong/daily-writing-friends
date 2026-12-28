import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { changedItBlocks } from './changed-tests.mjs';
import { runStryker, StrykerFailure } from './run-stryker.mjs';
import { classifyResults, formatCounts, isPassing } from './select-mutants.mjs';
import { sutFilesOf } from './sut-files.mjs';

const ts = createRequire(import.meta.url)('typescript');

const NO_SUT = { killed: 0, survived: 0, undecided: 0, mutantsTested: 0, coveredTotal: 0, survivors: [] };

function checkFile({ repoRoot, path, added, exists, read }) {
  const file = join(repoRoot, path);
  const source = read(path);
  const blocks = changedItBlocks({ ts, source, file, added });
  if (blocks.length === 0) {
    console.log(`  ${path}: 단언이 추가됐지만 \`it\`/\`test\` 안이 아니라 검사하지 않았다.`);
    return null;
  }
  const sutFiles = sutFilesOf({ ts, source, file, srcRoot: join(repoRoot, 'apps/web/src'), exists });
  if (sutFiles.length === 0) {
    const summary = classifyResults({ changedIts: blocks.map((block) => ({ name: block.name, mutantIds: [] })), selectedIds: [], results: [] });
    return { path, ...NO_SUT, ...summary };
  }
  return { path, ...runStryker({ repoRoot, testFile: file, sutFiles, blocks }) };
}

const describeResult = (repoRoot) => (result) => {
  const lines = result.undecided > 0 ? [`    undecided: 시험하기로 한 변이 ${result.undecided}개의 결과를 받지 못했다.`] : [];
  lines.unshift(`  ${result.path}: ${formatCounts(result)} (변이 ${result.mutantsTested}개 시험${result.mutantsTested < result.coveredTotal ? `, 실행된 ${result.coveredTotal}개 중 표본` : ''})`);
  for (const name of result.uncoveredIts) lines.push(`    uncovered: it('${name}')이 대상 코드의 변이 가능한 줄을 실행하지 않는다.`);
  for (const s of [...result.survivors].sort((a, b) => a.location.start.line - b.location.start.line)) lines.push(`    survived: ${relative(repoRoot, s.fileName)}:${s.location.start.line} ${s.mutatorName} → ${s.replacement}`);
  return lines;
};

/** @returns {Promise<number>} 종료 코드 */
export async function run({ repoRoot, files, exempt, exists, read }) {
  const started = Date.now();
  console.log('mutation test: 새로 쓴 `it` 단언의 방어력을 확인한다.');
  const results = [];
  for (const { path, added } of files) {
    try {
      const result = checkFile({ repoRoot, path, added, exists, read });
      if (result !== null) results.push(result);
    } catch (error) {
      if (!(error instanceof StrykerFailure)) throw error;
      console.error(`mutation test를 돌리지 못했다: ${path}\n${error.message.split('\n').filter((line) => /ERROR|failed|Unable|expected|Error/i.test(line)).slice(0, 6).join('\n')}\n테스트가 먼저 통과해야 한다.`);
      return 1;
    }
  }
  if (results.length === 0) return 0;
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const total = results.reduce((sum, r) => ({ killed: sum.killed + r.killed, survived: sum.survived + r.survived, uncovered: sum.uncovered + r.uncovered, undecided: sum.undecided + r.undecided }), { killed: 0, survived: 0, uncovered: 0, undecided: 0 });
  results.flatMap(describeResult(repoRoot)).forEach((line) => console.log(line));
  console.log(`  합계: ${formatCounts(total)} (${seconds}초)`);
  if (isPassing(total)) return 0;
  if (exempt?.trim()) {
    console.log(`  면제: ${exempt.trim()} (PR 본문 증적의 \`증명하지 못한 것\`에도 이유를 적는다)`);
    return 0;
  }
  console.error('mutation test 실패: survived나 uncovered가 있거나 변이 결과를 다 받지 못했다. 단언을 고치거나, 이유가 있으면 MUTATION_TEST_EXEMPT="<이유>" git commit 으로 면제한다.');
  return 1;
}
