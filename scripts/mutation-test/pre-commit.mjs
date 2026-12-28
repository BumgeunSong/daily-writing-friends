// pre-commit 진입점. staged 테스트 파일에 새 `it` 단언이 있을 때만 mutation test를 돈다.
// 면제: MUTATION_TEST_EXEMPT에 이유를 적으면 통과하고 이유를 출력한다.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ASSERTION } from '../pr-verification/test-evidence.mjs';
import { addedLinesOf, isTestFilePath } from './changed-tests.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const WEB_SRC = 'apps/web/src/';

const repoRoot = git('rev-parse', '--show-toplevel').trim();
const gitPlain = (...args) => git('-c', 'core.quotePath=false', ...args);
const stagedTests = gitPlain('diff', '--cached', '--name-only', '--diff-filter=ACMR').split('\n').filter((path) => path.startsWith(WEB_SRC) && isTestFilePath(path));

const withAssertions = stagedTests
  .map((path) => ({ path, added: addedLinesOf(git('diff', '--cached', '-U0', '--', path)) }))
  .filter(({ added }) => added.some(({ text }) => ASSERTION.test(text)));

if (withAssertions.length === 0) process.exit(0);

const partiallyStaged = withAssertions.filter(({ path }) => git('diff', '--name-only', '--', path).trim() !== '');
if (partiallyStaged.length > 0) {
  console.error(`mutation test: staged 내용과 작업 트리가 다른 테스트 파일은 검사하지 못한다. 전부 stage하거나 나머지 변경을 치운 뒤 commit한다.\n${partiallyStaged.map(({ path }) => `  ${path}`).join('\n')}`);
  process.exit(1);
}

const { run } = await import('./hook.mjs');
process.exit(await run({ repoRoot, files: withAssertions, exempt: process.env.MUTATION_TEST_EXEMPT, exists: existsSync, read: (path) => readFileSync(join(repoRoot, path), 'utf8') }));
