#!/usr/bin/env node
// 수정 후 게이트 러너. repo 루트에서 실행한다.
// usage: node scripts/sentry-autofix/verify.mjs [--base <ref>] <새 회귀 테스트 파일>...
//   base 기준 ref는 --base, 환경변수 SENTRY_AUTOFIX_BASE_REF, criteria.json 순으로 정한다(스택 PR은 부모 브랜치를 준다).
//
// 게이트는 아래 순서로 돌고 첫 실패에서 멈춘다. 결과는 PR 본문용 마크다운 표로 출력한다.
//   1. red-green: 새 테스트가 수정 상태에서는 통과하고, 수정 전에서는 실패해야 한다.
//      수정 전 상태는 base(origin 기준 merge-base)를 임시 git worktree로 체크아웃하고
//      새 테스트 파일만 복사해 만든다. 끝나면 worktree를 지운다.
//      통과하면 새 테스트 파일에 호출/로깅 단언 의심 패턴이 있는지 경고만 하는 Test quality 행을 덧붙인다(실패 아님).
//   2. type-check, lint, 전체 테스트. lint는 diff에 포함된 파일의 error만 센다.
//   3. 테스트 무결성: 기존 테스트 파일에서 테스트/expect 삭제, skip/only/todo 추가를 막는다.
//   4. diff 크기: 새 테스트를 뺀 변경 파일 수와 줄 수가 한도 이내여야 한다. 한도는 criteria.json.
//
// 순수 함수(단위 테스트 대상): parseArgs, resolveBaseRef, parseNumstat, checkSizeCap, checkTestIntegrity, checkTestQuality, filterLintErrors, renderTable.
// 부수효과(git, pnpm 실행): gatherDiff, gateRedGreen, gateCommand, gateLint, main.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

export const isTestFile = (p) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(p) || /(^|\/)__tests__\//.test(p);

/** CLI 인자를 `--base <ref>` 와 테스트 파일 경로로 나눈다. */
export function parseArgs(argv) {
  const tests = [];
  let base = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--base') base = argv[++i] ?? null;
    else if (argv[i].startsWith('--base=')) base = argv[i].slice('--base='.length) || null;
    else tests.push(argv[i]);
  }
  return { base, tests };
}

/** 우선순위: CLI 인자 > 환경변수 > criteria.json 기본값. */
export const resolveBaseRef = (cliBase, env, criteria) => cliBase || env.SENTRY_AUTOFIX_BASE_REF || criteria.baseRef;

/** `git diff --numstat` 출력을 [{file, added, removed}]로 바꾼다. 바이너리('-')는 0줄로 센다. */
export function parseNumstat(text) {
  return text
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const [a, r, ...rest] = l.split('\t');
      return { file: rest.join('\t'), added: Number(a) || 0, removed: Number(r) || 0 };
    });
}

/** 새 회귀 테스트를 뺀 변경 파일 수와 변경 줄 수가 상한 이내인지 본다. */
export function checkSizeCap(entries, newTestFiles, { maxChangedFiles, maxChangedLines }) {
  const excluded = new Set(newTestFiles);
  const counted = entries.filter((e) => !excluded.has(e.file));
  const lines = counted.reduce((n, e) => n + e.added + e.removed, 0);
  const files = counted.length;
  const pass = files <= maxChangedFiles && lines <= maxChangedLines;
  return { pass, detail: `${files}/${maxChangedFiles} files, ${lines}/${maxChangedLines} lines (new tests excluded)` };
}

const TEST_DECL = /^\s*(?:it|test)(?:\.\w+)?\s*[(`]/;
const EXPECT_CALL = /\bexpect(?:\.\w+)?\s*\(/;
const WEAKENING = /\b(?:it|test|describe)\.(?:skip|only|todo)\b|\b(?:xit|xtest|xdescribe)\s*\(/;

/**
 * 기존 테스트 파일 diff가 테스트를 지우거나 약화시켰는지 본다.
 * @param patch `git diff -U0` 통합 diff 문자열
 * @param deletedFiles 삭제된 파일 경로 목록
 */
export function checkTestIntegrity(patch, deletedFiles = []) {
  const violations = deletedFiles.filter(isTestFile).map((f) => `${f}: 테스트 파일 삭제`);
  let file = null;
  const stats = new Map();
  for (const line of patch.split('\n')) {
    if (line.startsWith('+++ ')) {
      file = line.slice(4).replace(/^b\//, '');
      if (line.includes('/dev/null')) file = null;
      continue;
    }
    if (line.startsWith('--- ') || !file || !isTestFile(file)) continue;
    const s = stats.get(file) ?? { rmTests: 0, addTests: 0, rmExpects: 0, addExpects: 0, weakened: 0 };
    stats.set(file, s);
    if (line.startsWith('-')) {
      if (TEST_DECL.test(line.slice(1))) s.rmTests++;
      if (EXPECT_CALL.test(line)) s.rmExpects++;
    } else if (line.startsWith('+')) {
      if (TEST_DECL.test(line.slice(1))) s.addTests++;
      if (EXPECT_CALL.test(line)) s.addExpects++;
      if (WEAKENING.test(line)) s.weakened++;
    }
  }
  for (const [f, s] of stats) {
    if (s.rmTests > s.addTests) violations.push(`${f}: it/test ${s.rmTests - s.addTests}개 순감소`);
    if (s.rmExpects > s.addExpects) violations.push(`${f}: expect ${s.rmExpects - s.addExpects}개 순감소`);
    if (s.weakened) violations.push(`${f}: skip/only/todo/x* ${s.weakened}건 추가`);
  }
  return { pass: violations.length === 0, detail: violations.length ? violations.join('; ') : 'no deleted or weakened tests', violations };
}

const QUALITY_SMELLS = [
  [/\.(?:toHaveBeen(?:Last|Nth)?Called\w*|toBeCalled\w*|toHaveReturned\w*)\b/, '호출 단언(toHaveBeenCalled*)'],
  [/\.mock\.(?:calls|results|lastCall)\b/, 'mock.calls 검사'],
  [/\bSentry\b[^\n]*\b(?:capture\w+|mock|spy)/i, 'Sentry capture 단언/스파이'],
  [/\b(?:spyOn|vi\.fn)\s*\([^)]*\b(?:console|logger)\b|\bexpect\s*\(\s*(?:console|logger)\b/, 'console/logger 스파이'],
];

/** 새 회귀 테스트 소스에서 호출/요청/로깅 단언처럼 보이는 줄을 찾는다. 경고 전용이다. */
export function checkTestQuality(source) {
  const warnings = [];
  source.split('\n').forEach((line, i) => {
    for (const [re, label] of QUALITY_SMELLS) if (re.test(line)) warnings.push(`L${i + 1}: ${label}`);
  });
  return warnings;
}

/** eslint `-f json` 결과에서 diff에 포함된 파일의 error만 남긴다. */
export function filterLintErrors(eslintResults, changedFiles, repoRoot) {
  const changed = new Set(changedFiles);
  return eslintResults
    .filter((r) => changed.has(relative(repoRoot, r.filePath)))
    .flatMap((r) =>
      r.messages
        .filter((m) => m.severity === 2)
        .map((m) => ({ file: relative(repoRoot, r.filePath), line: m.line, rule: m.ruleId, message: m.message })),
    );
}

export function renderTable(rows) {
  const esc = (s) => String(s).replace(/[\\|]/g, '\\$&').replace(/\n/g, ' ');
  return ['| Gate | Result | Detail |', '|---|---|---|', ...rows.map((r) => `| ${r.name} | ${r.warn ? 'WARN' : r.pass ? 'PASS' : 'FAIL'} | ${esc(r.detail)} |`)].join('\n');
}

// ---- 부수효과 영역 (git / pnpm 실행) ----

const run = (cmd, args, opts = {}) =>
  spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...opts });
const git = (...args) => run('git', args);
const tail = (s, n = 25) => s.trim().split('\n').slice(-n).join('\n');

function gatherDiff(baseRef) {
  const base = git('merge-base', 'HEAD', baseRef).stdout.trim();
  if (!base) throw new Error(`merge-base HEAD ${baseRef} 를 찾지 못했다. git fetch origin 을 먼저 실행한다.`);
  const entries = parseNumstat(git('diff', '--numstat', base).stdout);
  const untracked = git('ls-files', '--others', '--exclude-standard').stdout.split('\n').filter(Boolean);
  for (const f of untracked) {
    entries.push({ file: f, added: readFileSync(f, 'utf8').split('\n').length, removed: 0 });
  }
  const deleted = git('diff', '--name-only', '--diff-filter=D', base).stdout.split('\n').filter(Boolean);
  const added = git('diff', '--name-only', '--diff-filter=A', base).stdout.split('\n').filter(Boolean);
  const existingTests = entries
    .map((e) => e.file)
    .filter((f) => isTestFile(f) && !untracked.includes(f) && !added.includes(f) && !deleted.includes(f));
  const patch = existingTests.length ? git('diff', '-U0', base, '--', ...existingTests).stdout : '';
  return { base, entries, deleted, patch };
}

/** vitest 필터는 apps/web 기준 경로를 받으므로 루트 기준 경로에서 접두사를 뗀다. */
export const toWebRelative = (p) => p.replace(/^apps\/web\//, '');

function vitest(cwd, tests) {
  return run('pnpm', ['--filter', 'web', 'exec', 'vitest', 'run', ...tests.map(toWebRelative)], { cwd });
}

function gateRedGreen(tests, base, repoRoot) {
  if (tests.length === 0) return { name: 'red-green', pass: false, detail: '회귀 테스트 파일 경로가 없다' };
  const missing = tests.filter((t) => !existsSync(join(repoRoot, t)) || !isTestFile(t));
  if (missing.length) return { name: 'red-green', pass: false, detail: `테스트 파일 아님/없음: ${missing.join(', ')}` };

  const green = vitest(repoRoot, tests);
  if (green.status !== 0) {
    return { name: 'red-green', pass: false, detail: 'fix 적용 상태에서 회귀 테스트 실패', log: tail(green.stdout + green.stderr) };
  }

  const tmp = mkdtempSync(join(tmpdir(), 'autofix-base-'));
  const wt = join(tmp, 'wt');
  try {
    const add = git('worktree', 'add', '--detach', wt, base);
    if (add.status !== 0) return { name: 'red-green', pass: false, detail: `base worktree 생성 실패: ${tail(add.stderr, 3)}` };
    for (const d of ['node_modules', 'apps/web/node_modules']) symlinkSync(join(repoRoot, d), join(wt, d));
    for (const f of ['.env', '.env.local', 'apps/web/.env', 'apps/web/.env.local']) {
      if (existsSync(join(repoRoot, f))) symlinkSync(join(repoRoot, f), join(wt, f));
    }
    for (const t of tests) {
      mkdirSync(dirname(join(wt, t)), { recursive: true });
      copyFileSync(join(repoRoot, t), join(wt, t));
    }
    const red = vitest(wt, tests);
    if (red.status === 0) {
      return { name: 'red-green', pass: false, detail: 'fix 없는 base에서도 테스트가 통과한다 (회귀를 잡지 못함)' };
    }
    return { name: 'red-green', pass: true, detail: 'base에서 FAIL, fix에서 PASS' };
  } finally {
    git('worktree', 'remove', '--force', wt);
    rmSync(tmp, { recursive: true, force: true });
  }
}

function gateCommand(name, cmd, args) {
  const r = run(cmd, args);
  return r.status === 0
    ? { name, pass: true, detail: 'ok' }
    : { name, pass: false, detail: `exit ${r.status}`, log: tail(r.stdout + r.stderr) };
}

function gateLint(changedFiles, repoRoot) {
  const name = 'lint (changed files)';
  // stdout에 규칙이 찍는 잡출력이 섞이므로 JSON은 파일로 받는다.
  const out = join(mkdtempSync(join(tmpdir(), 'autofix-lint-')), 'eslint.json');
  const r = run('pnpm', ['--filter', 'web', 'exec', 'eslint', '-f', 'json', '-o', out, 'src/**/*.{js,jsx,ts,tsx}']);
  if (!existsSync(out)) return { name, pass: false, detail: 'eslint 결과 파일 없음', log: tail(r.stdout + r.stderr) };
  const errors = filterLintErrors(JSON.parse(readFileSync(out, 'utf8')), changedFiles, repoRoot);
  rmSync(dirname(out), { recursive: true, force: true });
  return errors.length === 0
    ? { name, pass: true, detail: '0 errors in changed files (기존 파일 오류는 제외)' }
    : { name, pass: false, detail: `${errors.length} errors`, log: errors.map((e) => `${e.file}:${e.line} ${e.rule} ${e.message}`).join('\n') };
}

function gateTestQuality(tests, repoRoot) {
  const warnings = tests.flatMap((t) => checkTestQuality(readFileSync(join(repoRoot, t), 'utf8')).map((w) => `${t} ${w}`));
  return warnings.length
    ? { name: 'test quality', pass: true, warn: true, detail: `${warnings.join('; ')} (경고만, 오너 검토)` }
    : { name: 'test quality', pass: true, detail: '의심 패턴 없음' };
}

function main() {
  const repoRoot = resolve(here, '../..');
  process.chdir(repoRoot);
  const criteria = JSON.parse(readFileSync(join(here, 'criteria.json'), 'utf8')).verify;
  const { base: cliBase, tests } = parseArgs(process.argv.slice(2));
  const diff = gatherDiff(resolveBaseRef(cliBase, process.env, criteria));
  const changedFiles = diff.entries.map((e) => e.file);

  const gates = [
    () => gateRedGreen(tests, diff.base, repoRoot),
    () => gateCommand('type-check', 'pnpm', ['type-check']),
    () => gateLint(changedFiles, repoRoot),
    () => gateCommand('test:run (full)', 'pnpm', ['test:run']),
    () => {
      const r = checkTestIntegrity(diff.patch, diff.deleted);
      return { name: 'test-integrity', pass: r.pass, detail: r.detail };
    },
    () => {
      const r = checkSizeCap(diff.entries, tests, criteria);
      return { name: 'diff-size', pass: r.pass, detail: r.detail };
    },
  ];

  const rows = [];
  for (const gate of gates) {
    const row = gate();
    rows.push(row);
    if (row.name === 'red-green' && row.pass) rows.push(gateTestQuality(tests, repoRoot));
    if (!row.pass) {
      if (row.log) console.error(`--- ${row.name} log (tail) ---\n${row.log}\n`);
      break;
    }
  }
  console.log(renderTable(rows));
  process.exit(rows.every((r) => r.pass) && rows.filter((r) => r.name !== 'test quality').length === gates.length ? 0 : 1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
