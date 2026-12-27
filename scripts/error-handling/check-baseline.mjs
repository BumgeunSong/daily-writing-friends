// 사용: node scripts/error-handling/check-baseline.mjs [--update]
// 기준선보다 위반이 늘면 실패한다. --update는 건수가 줄었을 때만 기준선을 낮춘다(늘리기 불가).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareToBaseline, countViolations, sortCounts, totalOf } from './baseline.mjs';

const RULE_IDS = [
  'local/no-swallowed-error',
  'local/consume-supabase-error',
  'local/no-capture-in-on-error',
  'local/no-generic-error-throw',
  'local/closed-value-bypass',
  'local/no-literal-no-action-message',
];
const here = dirname(fileURLToPath(import.meta.url));
const webDir = resolve(here, '../../apps/web');
const baselinePath = resolve(here, 'baseline.json');
const update = process.argv.includes('--update');

function runEslint() {
  try {
    return execFileSync(
      'pnpm',
      ['exec', 'eslint', '-c', 'eslint.error-handling.config.js', '-f', 'json', 'src'],
      { cwd: webDir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    );
  } catch (error) {
    // eslint는 위반이 있으면 종료 코드 1이지만 JSON은 stdout에 있다.
    if (error.stdout) return error.stdout;
    throw error;
  }
}

const current = countViolations(JSON.parse(runEslint()), RULE_IDS, webDir);
const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
const { increases, decreases } = compareToBaseline(baseline, current);

if (increases.length > 0) {
  console.error('에러 핸들링 위반이 기준선보다 늘었다. 기준선은 줄기만 한다.');
  for (const i of increases) console.error(`  ${i.rule} ${i.file}: ${i.before} -> ${i.after}`);
  process.exit(1);
}

if (decreases.length > 0) {
  if (update) {
    writeFileSync(baselinePath, `${JSON.stringify(sortCounts(current), null, 2)}\n`);
    console.log(`기준선을 낮췄다. 남은 위반 ${totalOf(current)}건.`);
  } else {
    console.error('위반이 줄었다. 기준선을 낮추려면 `pnpm error-handling:update`를 실행한다.');
    for (const d of decreases) console.error(`  ${d.rule} ${d.file}: ${d.before} -> ${d.after}`);
    process.exit(1);
  }
} else {
  console.log(`기준선과 같다. 위반 ${totalOf(current)}건.`);
}
