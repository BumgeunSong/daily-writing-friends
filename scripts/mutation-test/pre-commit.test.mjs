import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const HOOK = join(dirname(fileURLToPath(import.meta.url)), 'pre-commit.mjs');
const FAST_PATH_SECONDS = 5;

function commitCandidate(files) {
  const repo = mkdtempSync(join(tmpdir(), 'mutation-hook-'));
  const git = (...args) => execFileSync('git', args, { cwd: repo });
  git('init', '-q');
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), content);
  }
  git('add', '-A');
  return repo;
}

function runHook(repo) {
  const started = Date.now();
  const result = spawnSync('node', [HOOK], { cwd: repo, encoding: 'utf8' });
  return { ...result, seconds: (Date.now() - started) / 1000 };
}

const SKIPPED = [
  ['테스트가 아닌 파일만 staged', { 'apps/web/src/a.ts': 'export const a = 1;\nexpect(a).toBe(1);\n' }],
  ['단언이 없는 테스트 파일', { 'apps/web/src/a.test.ts': "it('a', () => { const a = 1; });\n" }],
  ['웹 앱 밖의 테스트 파일', { 'scripts/a.test.mjs': "it('a', () => { expect(1).toBe(1); });\n" }],
];

for (const [name, files] of SKIPPED) {
  test(`${name}이면 mutation test를 돌리지 않고 바로 끝낸다`, () => {
    const repo = commitCandidate(files);
    try {
      const result = runHook(repo);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout, '');
      assert.ok(result.seconds < FAST_PATH_SECONDS, `${result.seconds}초`);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
}

test('SUT를 import하지 않는 새 it은 uncovered라 commit을 막고 면제 이유가 있으면 통과시킨다', () => {
  const repo = commitCandidate({ 'apps/web/src/a.test.ts': "import { it, expect } from 'vitest';\nit('아무것도 실행하지 않는다', () => { expect(1).toBe(1); });\n" });
  try {
    const blocked = runHook(repo);
    assert.equal(blocked.status, 1);
    assert.match(blocked.stdout, /uncovered 1/);
    const exempted = spawnSync('node', [HOOK], { cwd: repo, encoding: 'utf8', env: { ...process.env, MUTATION_TEST_EXEMPT: '대상 코드가 없는 순수 상수 확인' } });
    assert.equal(exempted.status, 0);
    assert.match(exempted.stdout, /면제: 대상 코드가 없는 순수 상수 확인/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('staged 내용과 작업 트리가 다른 테스트 파일은 검사하지 못하므로 commit을 막는다', () => {
  const repo = commitCandidate({ 'apps/web/src/a.test.ts': "import { it, expect } from 'vitest';\nit('a', () => { expect(1).toBe(1); });\n" });
  try {
    writeFileSync(join(repo, 'apps/web/src/a.test.ts'), "import { it, expect } from 'vitest';\nit('a', () => { expect(1).toBe(2); });\n");
    const result = runHook(repo);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /staged 내용과 작업 트리가 다른/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('it 밖에 단언이 추가된 파일은 검사하지 않았다고 알리고 통과시킨다', () => {
  const repo = commitCandidate({ 'apps/web/src/a.test.ts': "import { expect } from 'vitest';\nexpect(1).toBe(1);\n" });
  try {
    const result = runHook(repo);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /it`\/`test` 안이 아니라 검사하지 않았다/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
