import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { compareToBaseline, countViolations } from '../error-handling/baseline.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { ESLint } = createRequire(resolve(repoRoot, 'apps/web/package.json'))('eslint');
const RULE_IDS = ['local/no-plain-comment'];

async function violationsAt(filePath, code) {
  const eslint = new ESLint({ cwd: repoRoot, overrideConfigFile: resolve(repoRoot, 'apps/web/eslint.comments.config.js') });
  const results = await eslint.lintText(code, { filePath: resolve(repoRoot, filePath) });
  return countViolations(results, RULE_IDS, repoRoot);
}

const PLAIN = '// 설명\nexport const a = 1;\n';
const DOCUMENTED = '/** 값이다. */\nexport const a = 1;\n';

test('앱 코드 4곳의 일반 주석을 센다', async () => {
  for (const file of [
    'apps/web/src/post/a.ts',
    'apps/admin/src/a.tsx',
    'apps/mcp/lib/a.ts',
    'supabase/functions/_shared/a.ts',
  ]) {
    const counts = await violationsAt(file, PLAIN);
    assert.deepEqual(counts, { 'local/no-plain-comment': { [file]: 1 } }, file);
  }
});

test('JSDoc만 있는 파일은 위반이 없다', async () => {
  assert.deepEqual(await violationsAt('apps/web/src/post/a.ts', DOCUMENTED), {});
});

test('테스트와 생성 파일은 범위 밖이다', async () => {
  for (const file of [
    'apps/web/src/post/a.test.ts',
    'apps/web/src/test/helper.ts',
    'apps/web/src/shared/external/database.types.ts',
    'supabase/functions/newsletter-send/tests/worker-test.ts',
  ]) {
    assert.deepEqual(await violationsAt(file, PLAIN), {}, file);
  }
});

test('파일 안의 eslint-disable로 게이트를 끌 수 없다', async () => {
  const code = '/* eslint-disable local/no-plain-comment -- 끄기 시도 */\n// 설명\nexport const a = 1;\n';
  const counts = await violationsAt('apps/web/src/post/a.ts', code);
  assert.equal(counts['local/no-plain-comment']['apps/web/src/post/a.ts'], 1);
});

test('새 위반은 기준선 비교에서 늘어난 것으로 잡힌다', async () => {
  const file = 'apps/web/src/post/a.ts';
  const current = await violationsAt(file, PLAIN);
  const { increases } = compareToBaseline({}, current);
  assert.deepEqual(increases, [{ rule: 'local/no-plain-comment', file, before: 0, after: 1 }]);
});
