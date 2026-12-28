// commit-msg hook 진입점. LLM을 부르지 않고 staged 테스트 파일의 diff만 본다.
// 단언이 바뀐 commit에만 trailer를 요구한다. 단언이 없는 commit은 git diff 한 번 외에 하는 일이 없다.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseAddedLines } from '../pr-verification/diff.mjs';
import { assertionsChanged, checkCommit, TRAILER_KEY, SKIP_VALUE } from './trailer.mjs';

const messageFile = process.argv[2];
const stagedDiff = execFileSync('git', ['-c', 'core.quotePath=false', 'diff', '--cached', '--no-color', '-U0', '--diff-filter=ACMR'], {
  encoding: 'utf8',
  maxBuffer: 256 * 1024 * 1024,
});
const changed = assertionsChanged(parseAddedLines(stagedDiff));
const result = checkCommit({ message: readFileSync(messageFile, 'utf8'), changed });
if (result.ok) process.exit(0);

console.error(`✗ ${result.problem}`);
console.error(`  mutation-verification skill 절차대로 확인한 뒤 메시지 끝에 적는다.`);
console.error(`  ${TRAILER_KEY}: killed 3 / survived 1(아무도 안 지킴)`);
console.error(`  단언을 안 건드린 변경은 trailer가 필요 없다. ${SKIP_VALUE}는 단언이 바뀌지 않은 commit에만 쓴다.`);
process.exit(1);
