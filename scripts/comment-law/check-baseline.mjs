import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareToBaseline, countViolations, sortCounts, totalOf } from '../error-handling/baseline.mjs';

/**
 * 사용: node scripts/comment-law/check-baseline.mjs [--update | --seed]
 * 기준선보다 위반이 늘면 실패한다. --update는 건수가 줄었을 때만 기준선을 낮춘다.
 * --seed는 규칙을 새로 켜거나 범위가 넓어져 기준선이 늘어야 할 때 현재 건수로 덮어쓴다. 늘어난 diff는 리뷰가 본다.
 * 기준선 비교 로직은 에러 핸들링 법과 같은 모듈을 쓴다.
 */
const RULE_IDS = ['local/no-plain-comment'];
const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../..');
const configPath = resolve(repoRoot, 'apps/web/eslint.comments.config.js');
const baselinePath = resolve(here, 'baseline.json');
const update = process.argv.includes('--update');
const seed = process.argv.includes('--seed');

const { ESLint } = createRequire(resolve(repoRoot, 'apps/web/package.json'))('eslint');
const eslint = new ESLint({ cwd: repoRoot, overrideConfigFile: configPath });
const results = await eslint.lintFiles(['apps', 'supabase/functions']);

const parseFailures = results.flatMap((r) => r.messages.filter((m) => m.fatal).map((m) => `${r.filePath}: ${m.message}`));
if (parseFailures.length > 0) {
  console.error('파싱에 실패한 파일이 있어 검사를 신뢰할 수 없다.');
  for (const f of parseFailures) console.error(`  ${f}`);
  process.exit(1);
}

const current = countViolations(results, RULE_IDS, repoRoot);
if (seed) {
  writeFileSync(baselinePath, `${JSON.stringify(sortCounts(current), null, 2)}\n`);
  console.log(`기준선을 현재 건수로 썼다. 위반 ${totalOf(current)}건.`);
  process.exit(0);
}

const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
const { increases, decreases } = compareToBaseline(baseline, current);

if (increases.length > 0) {
  console.error('일반 주석이 기준선보다 늘었다. 기준선은 줄기만 한다.');
  for (const i of increases) console.error(`  ${i.rule} ${i.file}: ${i.before} -> ${i.after}`);
  process.exit(1);
}

if (decreases.length === 0) {
  console.log(`기준선과 같다. 위반 ${totalOf(current)}건.`);
} else if (update) {
  writeFileSync(baselinePath, `${JSON.stringify(sortCounts(current), null, 2)}\n`);
  console.log(`기준선을 낮췄다. 남은 위반 ${totalOf(current)}건.`);
} else {
  console.error('위반이 줄었다. 기준선을 낮추려면 `pnpm comment-law:update`를 실행한다.');
  for (const d of decreases) console.error(`  ${d.rule} ${d.file}: ${d.before} -> ${d.after}`);
  process.exit(1);
}
