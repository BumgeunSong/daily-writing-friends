import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PROBLEM } from './trailer.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TEST_PATH = 'apps/web/src/post/visibility.test.ts';
const WEAK = "it('비공개 글은 작성자만 본다', () => {\n  expect(canSee(post, viewer)).toBe(false);\n});\n";
let repo;
let sequence = 0;

const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });

function runHook(message) {
  const file = join(repo, `msg-${sequence++}.txt`);
  writeFileSync(file, message);
  return spawnSync('node', [join(repo, 'scripts/mutation-trailer/commit-msg.mjs'), file], { cwd: repo, encoding: 'utf8' });
}

function stage(path, content) {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), content);
  git('add', path);
}

before(() => {
  repo = mkdtempSync(join(tmpdir(), 'mutation-trailer-'));
  mkdirSync(join(repo, 'scripts'), { recursive: true });
  cpSync(join(ROOT, 'scripts/mutation-trailer'), join(repo, 'scripts/mutation-trailer'), { recursive: true });
  cpSync(join(ROOT, 'scripts/pr-verification'), join(repo, 'scripts/pr-verification'), { recursive: true });
  git('init', '-q');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  stage('README.md', 'x\n');
  git('commit', '-q', '-m', 'chore: 시작', '--no-verify');
});

beforeEach(() => git('reset', '-q', '--hard'));

after(() => rmSync(repo, { recursive: true, force: true }));

test('단언이 바뀐 commit에 trailer가 없으면 막는다', () => {
  stage(TEST_PATH, WEAK);
  const result = runHook('test: 비공개 글 단언\n');
  assert.equal(result.status, 1);
  assert.ok(result.stderr.includes(PROBLEM.MISSING));
});

test('형식이 틀린 trailer는 막는다', () => {
  stage(TEST_PATH, WEAK);
  const result = runHook('test: 비공개 글 단언\n\nMutation-Verified: done\n');
  assert.equal(result.status, 1);
  assert.ok(result.stderr.includes(PROBLEM.BAD_FORMAT));
});

test('단언이 바뀌었는데 skip이면 막는다', () => {
  stage(TEST_PATH, WEAK);
  const result = runHook('test: 비공개 글 단언\n\nMutation-Verified: skip(no assertion change)\n');
  assert.equal(result.status, 1);
  assert.ok(result.stderr.includes(PROBLEM.SKIP_WITH_CHANGE));
});

test('올바른 trailer가 있으면 통과한다', () => {
  stage(TEST_PATH, WEAK);
  const result = runHook('test: 비공개 글 단언\n\nMutation-Verified: killed 3 / survived 1(아무도 안 지킴)\n');
  assert.equal(result.status, 0, result.stderr);
});

test('단언이 없는 테스트 변경은 trailer 없이 통과하고 아무것도 출력하지 않는다', () => {
  stage(TEST_PATH, WEAK);
  git('commit', '-q', '-m', 'test: 단언', '--no-verify');
  stage(TEST_PATH, `import { canSee } from './visibility';\n${WEAK}`);
  const result = runHook('refactor: import 정리\n');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout + result.stderr, '');
});

test('테스트가 아닌 파일만 바뀐 commit은 통과한다', () => {
  stage('apps/web/src/post/visibility.ts', 'export const canSee = () => false;\n');
  assert.equal(runHook('fix: 공개 범위 수정\n').status, 0);
});
