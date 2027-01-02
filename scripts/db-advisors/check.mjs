import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const GATED_LINTS = ['unindexed_foreign_keys'];

const isGated = (result) => result.level === 'ERROR' || GATED_LINTS.includes(result.name);

export function evaluateAdvisors(results, allowlist) {
  const gated = results.filter(isGated);
  const presentKeys = new Set(gated.map((result) => result.cacheKey));
  const allowedKeys = Object.keys(allowlist);

  return {
    unexpected: gated.filter((result) => !(result.cacheKey in allowlist)),
    reasonless: allowedKeys.filter((key) => typeof allowlist[key] !== 'string' || allowlist[key].trim() === ''),
    stale: allowedKeys.filter((key) => !presentKeys.has(key)),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = dirname(fileURLToPath(import.meta.url));
  const allowlist = JSON.parse(readFileSync(resolve(dir, 'allowlist.json'), 'utf8'));

  let output;
  try {
    output = execFileSync(
      'supabase',
      ['db', 'advisors', '--local', '--type', 'all', '--level', 'info', '--fail-on', 'none', '--output-format', 'json'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
    );
  } catch (error) {
    console.error(`supabase db advisors 실행에 실패했다: ${error.message}`);
    process.exit(1);
  }

  const { unexpected, reasonless, stale } = evaluateAdvisors(JSON.parse(output).results, allowlist);

  for (const result of unexpected) console.error(`허용되지 않은 ${result.level} ${result.cacheKey}: ${result.detail}`);
  for (const key of reasonless) console.error(`allowlist 항목에 이유가 없다: ${key}`);
  for (const key of stale) console.error(`allowlist 항목이 더 이상 나오지 않는다. 지운다: ${key}`);

  if (unexpected.length + reasonless.length + stale.length > 0) {
    console.error('고치거나, 의도한 예외면 scripts/db-advisors/allowlist.json에 이유와 함께 넣는다.');
    process.exit(1);
  }
  console.log('DB advisors 게이트를 통과했다.');
}
