import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { ESLint } from 'eslint';
import { resolve } from 'node:path';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { webDir } from './lint-probe.mjs';

const probePath = resolve(webDir, 'src/test/tier-separation.test.ts');

async function isIgnoredBy(configFile) {
  const eslint = new ESLint({ cwd: webDir, overrideConfigFile: resolve(webDir, configFile) });
  return eslint.isPathIgnored(probePath);
}

test('프로덕션 린트 두 곳은 테스트 영역을 제외한다', async () => {
  assert.equal(await isIgnoredBy('eslint.config.js'), true);
  assert.equal(await isIgnoredBy('eslint.error-handling.config.js'), true);
});

test('테스트 린트는 테스트 영역을 본다', async () => {
  assert.equal(await isIgnoredBy('eslint.test.config.js'), false);
});

test('공식 플러그인 둘이 테스트 config에 로드된다', async () => {
  const eslint = new ESLint({ cwd: webDir, overrideConfigFile: resolve(webDir, 'eslint.test.config.js') });
  const { plugins } = await eslint.calculateConfigForFile(probePath);
  assert.ok('testing-library' in plugins);
  assert.ok('vitest' in plugins);
});

test('이유 없는 off는 던지고 이유 있는 off는 off로 바꾼다', async () => {
  const { turnOffWithReasons } = await import('../../apps/web/eslint.turn-off-with-reasons.js');
  assert.deepEqual(turnOffWithReasons({ 'a/b': '이 프로젝트에서는 오탐이다' }), { 'a/b': 'off' });
  assert.throws(() => turnOffWithReasons({ 'a/b': '' }), /이유/);
  assert.throws(() => turnOffWithReasons({ 'a/b': '   ' }), /이유/);
  assert.throws(() => turnOffWithReasons({ 'a/b': true }), /이유/);
});

test('src의 모든 린트 대상 파일은 프로덕션과 테스트 린트 중 정확히 한 곳에만 걸린다', async () => {
  const files = execFileSync('git', ['ls-files', 'src/**/*.ts', 'src/**/*.tsx', 'src/**/*.js', 'src/**/*.jsx'], { cwd: webDir, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)
    .filter((file) => !file.endsWith('database.types.ts'));
  const production = new ESLint({ cwd: webDir, overrideConfigFile: resolve(webDir, 'eslint.config.js') });
  const test = new ESLint({ cwd: webDir, overrideConfigFile: resolve(webDir, 'eslint.test.config.js') });
  const isLinted = async (eslint, file) =>
    !(await eslint.isPathIgnored(resolve(webDir, file))) &&
    (await eslint.calculateConfigForFile(resolve(webDir, file))) !== undefined;

  const unlinted = [];
  const doubled = [];
  for (const file of files) {
    const count = Number(await isLinted(production, file)) + Number(await isLinted(test, file));
    if (count === 0) unlinted.push(file);
    if (count === 2) doubled.push(file);
  }
  assert.deepEqual(unlinted, []);
  assert.deepEqual(doubled, []);
});

function collectedByRunner() {
  const listPath = resolve(tmpdir(), `vitest-collected-${process.pid}.json`);
  try {
    execFileSync('pnpm', ['exec', 'vitest', 'list', '--filesOnly', `--json=${listPath}`], { cwd: webDir, stdio: 'ignore' });
    return JSON.parse(readFileSync(listPath, 'utf8')).map(({ file }) => file.slice(webDir.length + 1));
  } finally {
    rmSync(listPath, { force: true });
  }
}

test('테스트 영역의 테스트 파일은 러너 수집 목록에 있고, 러너가 모으는 파일은 모두 테스트 영역이다', async () => {
  const files = execFileSync('git', ['ls-files', 'src'], { cwd: webDir, encoding: 'utf8' }).split('\n').filter(Boolean);
  const test = new ESLint({ cwd: webDir, overrideConfigFile: resolve(webDir, 'eslint.test.config.js') });
  const inTestScope = async (file) => !(await test.isPathIgnored(resolve(webDir, file)));
  const testFilesInScope = [];
  for (const file of files) {
    if (/\.(test|spec)\.[jt]sx?$/.test(file) && (await inTestScope(file))) testFilesInScope.push(file);
  }
  const collected = collectedByRunner();
  assert.deepEqual(testFilesInScope.filter((file) => !collected.includes(file)), []);
  const outOfScope = [];
  for (const file of collected) {
    if (!(await inTestScope(file))) outOfScope.push(file);
  }
  assert.deepEqual(outOfScope, []);
});
