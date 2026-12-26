// 사용: node scripts/test-quality/check-baseline.mjs [--update | --seed]
// 테스트 영역의 모든 린트 위반(경고 포함)이 기준선보다 늘면 실패한다. --update는 건수가 줄었을 때만 기준선을 낮춘다.
// --seed는 규칙을 새로 켜서 기준선이 늘어야 할 때 현재 건수로 덮어쓴다. 늘어난 diff는 리뷰가 본다.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareToBaseline, countViolations, sortCounts, totalOf } from '../error-handling/baseline.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const webDir = resolve(here, '../../apps/web');
const baselinePath = resolve(here, 'baseline.json');
const update = process.argv.includes('--update');
const seed = process.argv.includes('--seed');

function runEslint() {
  try {
    return execFileSync('pnpm', ['exec', 'eslint', '-c', 'eslint.test.config.js', '-f', 'json', 'src'], {
      cwd: webDir,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (error) {
    if (error.stdout) return error.stdout;
    throw error;
  }
}

const current = countViolations(JSON.parse(runEslint()), null, webDir);
if (seed) {
  writeFileSync(baselinePath, `${JSON.stringify(sortCounts(current), null, 2)}\n`);
  console.log(`기준선을 현재 건수로 썼다. 위반 ${totalOf(current)}건.`);
  process.exit(0);
}

const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
const { increases, decreases } = compareToBaseline(baseline, current);

if (increases.length > 0) {
  console.error('테스트 품질 위반이 기준선보다 늘었다. 기준선은 줄기만 한다.');
  for (const i of increases) console.error(`  ${i.rule} ${i.file}: ${i.before} -> ${i.after}`);
  process.exit(1);
}

if (decreases.length > 0) {
  if (update) {
    writeFileSync(baselinePath, `${JSON.stringify(sortCounts(current), null, 2)}\n`);
    console.log(`기준선을 낮췄다. 남은 위반 ${totalOf(current)}건.`);
  } else {
    console.error('위반이 줄었다. 기준선을 낮추려면 `pnpm test-quality:update`를 실행한다.');
    for (const d of decreases) console.error(`  ${d.rule} ${d.file}: ${d.before} -> ${d.after}`);
    process.exit(1);
  }
} else {
  console.log(`기준선과 같다. 위반 ${totalOf(current)}건.`);
}
