// CI에서 PR의 commit 목록을 JSON으로 뽑는다. 인자: 기준 ref, head sha. 출력: [{ sha, message, addedLines }].
// merge commit은 건너뛴다. 기준 branch를 합친 commit은 단언을 새로 쓰지 않는다.
import { execFileSync } from 'node:child_process';
import { parseAddedLines } from './diff.mjs';

const [base, head] = process.argv.slice(2);
const git = (...args) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

const shas = git('rev-list', '--no-merges', '--reverse', `${base}..${head}`).split('\n').filter(Boolean);
const commits = shas.map((sha) => ({
  sha,
  message: git('show', '-s', '--format=%B', sha),
  addedLines: parseAddedLines(git('show', '--format=', '--no-color', '-U0', '--diff-filter=ACMR', sha)),
}));
process.stdout.write(JSON.stringify(commits));
