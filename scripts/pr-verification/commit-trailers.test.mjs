import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeCommitTrailers, COMMIT_KIND } from './commit-trailers.mjs';
import { judge } from './judge.mjs';
import { renderReport } from './report.mjs';
import { PROBLEM } from '../mutation-trailer/trailer.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TEST_PATH = 'apps/web/src/comment/replyCount.test.ts';
const ASSERTING = { [TEST_PATH]: ["  expect(countReplies(comment)).toBe(2);"] };
const commit = (sha, message, addedLines = ASSERTING) => ({ sha, message, addedLines });
const GOOD = 'test: 답글 수 단언\n\nMutation-Verified: killed 2 / survived 0\n';

test('단언이 바뀐 commit에 trailer가 없으면 그 commit을 지목한다', () => {
  const result = judgeCommitTrailers([commit('aaaaaaa1111', 'test: 답글 수 단언\n')]);
  assert.deepEqual(result, { checked: true, findings: [{ kind: COMMIT_KIND, message: `aaaaaaa: ${PROBLEM.MISSING}` }] });
});

test('올바른 trailer가 있으면 위반이 없다', () => {
  assert.deepEqual(judgeCommitTrailers([commit('aaaaaaa1111', GOOD)]), { checked: true, findings: [] });
});

test('단언이 없는 commit은 trailer가 없어도 위반이 아니다', () => {
  assert.deepEqual(judgeCommitTrailers([commit('bbbbbbb2222', 'fix: 답글 수 계산', {})]).findings, []);
});

test('여러 commit 중 위반인 것만 지목한다', () => {
  const { findings } = judgeCommitTrailers([commit('aaaaaaa1111', GOOD), commit('ccccccc3333', 'test: 또\n\nMutation-Verified: skip(no assertion change)\n')]);
  assert.deepEqual(findings, [{ kind: COMMIT_KIND, message: `ccccccc: ${PROBLEM.SKIP_WITH_CHANGE}` }]);
});

test('commit 목록을 받지 못하면 판정하지 않았다고 표시한다', () => {
  assert.deepEqual(judgeCommitTrailers(undefined), { checked: false, findings: [] });
});

const BODY = `## 왜 했는지
- 답글 수를 센다.

## 증적
### 1. 검증
| 변경 종류 | 케이스 | 검증 환경 | 결과 | 증적 |
|---|---|---|---|---|
| 로직 | 답글 수 | vitest | 통과 | 단위 테스트 통과 |

검증 SHA: abcdef1
컨벤션 10개 중 통과 3, 대상 없음 7, 위반 0, 기준선 23→23

### 2. 독립 리뷰
독립 리뷰: 했다 (검토 SHA: abcdef1)
- 발견 없음

### 3. 증명하지 못한 것
- 없음
`;
const judgeCommits = (commits) => judge({ body: BODY, headSha: 'abcdef1234', files: ['apps/web/src/comment/replyCount.ts', TEST_PATH], commits });

test('CI의 judge가 trailer 누락 commit을 섀도 위반으로 보여 준다', () => {
  const result = judgeCommits([commit('aaaaaaa1111', 'test: 답글 수 단언\n')]);
  assert.equal(result.commitsChecked, true);
  assert.ok(result.shadowFindings.some((f) => f.kind === COMMIT_KIND && f.message.startsWith('aaaaaaa:')));
  assert.match(renderReport(result), /\[Mutation-Verified\] aaaaaaa:/);
});

test('trailer 누락은 판정 상태를 바꾸지 않는다', () => {
  assert.equal(judgeCommits([commit('aaaaaaa1111', 'test: 답글 수 단언\n')]).status, judgeCommits([commit('aaaaaaa1111', GOOD)]).status);
});

test('commit 목록이 없으면 리포트가 판정하지 않았다고 적는다', () => {
  const result = judgeCommits(undefined);
  assert.equal(result.commitsChecked, false);
  assert.match(renderReport(result), /commit trailer 판정 안 함/);
});

function runCli(files, env) {
  return spawnSync('node', ['scripts/pr-verification/run.mjs', ...files], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PR_BODY: BODY, HEAD_SHA: 'abcdef1234', ...env } });
}

test('commit 목록 파일이 깨졌으면 통과로 치지 않고 판정하지 않았다고 적는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'judge-commits-'));
  try {
    const filesPath = join(dir, 'files.txt');
    const commitsPath = join(dir, 'commits.json');
    writeFileSync(filesPath, `apps/web/src/comment/replyCount.ts\n${TEST_PATH}\n`);
    writeFileSync(commitsPath, '{깨진 json');
    const out = runCli([filesPath, join(dir, 'no.diff'), commitsPath]).stdout;
    assert.match(out, /commit trailer 판정 안 함/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI가 commit 목록 파일을 읽어 trailer 누락을 보고한다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'judge-commits-'));
  try {
    const filesPath = join(dir, 'files.txt');
    const commitsPath = join(dir, 'commits.json');
    writeFileSync(filesPath, `apps/web/src/comment/replyCount.ts\n${TEST_PATH}\n`);
    writeFileSync(commitsPath, JSON.stringify([commit('aaaaaaa1111', 'test: 답글 수 단언\n')]));
    const result = runCli([filesPath, join(dir, 'no.diff'), commitsPath]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /\[Mutation-Verified\] aaaaaaa:/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('read-commits가 --no-verify로 만든 trailer 없는 commit을 뽑아낸다', () => {
  const repo = mkdtempSync(join(tmpdir(), 'read-commits-'));
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
  try {
    mkdirSync(join(repo, 'scripts'), { recursive: true });
    cpSync(join(ROOT, 'scripts/pr-verification'), join(repo, 'scripts/pr-verification'), { recursive: true });
    cpSync(join(ROOT, 'scripts/mutation-trailer'), join(repo, 'scripts/mutation-trailer'), { recursive: true });
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 't');
    writeFileSync(join(repo, 'a.txt'), 'x\n');
    git('add', 'a.txt');
    git('commit', '-q', '-m', 'chore: 시작');
    git('checkout', '-q', '-b', 'feature');
    mkdirSync(join(repo, 'apps/web/src/comment'), { recursive: true });
    writeFileSync(join(repo, TEST_PATH), "expect(countReplies(comment)).toBe(2);\n");
    git('add', TEST_PATH);
    git('commit', '-q', '--no-verify', '-m', 'test: 답글 수 단언');
    const head = git('rev-parse', 'HEAD').trim();
    const out = execFileSync('node', ['scripts/pr-verification/read-commits.mjs', 'main', head], { cwd: repo, encoding: 'utf8' });
    const commits = JSON.parse(out);
    assert.equal(commits.length, 1);
    assert.deepEqual(commits[0].addedLines, { [TEST_PATH]: ['expect(countReplies(comment)).toBe(2);'] });
    assert.equal(judgeCommitTrailers(commits).findings.length, 1);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('구형식 본문 PR도 commit trailer를 판정한다', () => {
  const result = judge({ body: '## 검증\n- 했다\n', headSha: 'abcdef1234', files: ['apps/web/src/comment/replyCount.ts'], commits: [commit('aaaaaaa1111', 'test: x\n')] });
  assert.equal(result.commitsChecked, true);
  assert.equal(result.shadowFindings.length, 1);
});

test('원소 모양이 틀린 commit 목록은 판정하지 않았다고 적는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'judge-commits-'));
  try {
    const filesPath = join(dir, 'files.txt');
    const commitsPath = join(dir, 'commits.json');
    writeFileSync(filesPath, `apps/web/src/comment/replyCount.ts\n${TEST_PATH}\n`);
    writeFileSync(commitsPath, '[null, {}]');
    const result = runCli([filesPath, join(dir, 'no.diff'), commitsPath]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /commit trailer 판정 안 함/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('면제 PR은 commit trailer도 판정하지 않는다', () => {
  const result = judge({ body: '', headSha: 'abcdef1234', files: ['docs/a.md'], commits: [commit('aaaaaaa1111', 'test: x\n')] });
  assert.equal(result.status, 'exempt');
  assert.equal(result.commitsChecked, false);
  assert.match(renderReport(result), /^(?!.*commit trailer 판정 안 함)/s);
});

test('addedLines 값의 모양이 틀린 commit 목록은 판정하지 않았다고 적는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'judge-commits-'));
  try {
    const filesPath = join(dir, 'files.txt');
    const commitsPath = join(dir, 'commits.json');
    writeFileSync(filesPath, `apps/web/src/comment/replyCount.ts\n${TEST_PATH}\n`);
    writeFileSync(commitsPath, JSON.stringify([{ sha: 'a', message: 'm', addedLines: { [TEST_PATH]: 'expect(' } }]));
    const result = runCli([filesPath, join(dir, 'no.diff'), commitsPath]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /commit trailer 판정 안 함/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('배열이 아닌 commit 목록 JSON은 판정하지 않았다고 적는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'judge-commits-'));
  try {
    const filesPath = join(dir, 'files.txt');
    const commitsPath = join(dir, 'commits.json');
    writeFileSync(filesPath, `apps/web/src/comment/replyCount.ts\n${TEST_PATH}\n`);
    writeFileSync(commitsPath, 'null');
    assert.match(runCli([filesPath, join(dir, 'no.diff'), commitsPath]).stdout, /commit trailer 판정 안 함/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
