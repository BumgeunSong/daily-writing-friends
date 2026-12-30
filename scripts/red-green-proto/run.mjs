// 프로토타입(이슈 1054). 사용: node run.mjs <worktree> <mergeSha>...
// 각 PR(squash merge sha)에 대해 head=sha, base=sha^. 격리 worktree에서 vitest만 돈다.
import { execFileSync, spawnSync } from 'node:child_process';
import { classify, isVitest } from './classify.mjs';
const [wt, ...shas] = process.argv.slice(2);
const sh = (c, a, o = {}) => execFileSync(c, a, { encoding: 'utf8', ...o }).trim();
const git = (...a) => sh('git', ['-C', wt, ...a]);

let installedLock = '';
function checkout(ref) {
  git('checkout', '-qf', ref); git('clean', '-qfd', '--', 'apps', 'supabase');
  const lock = git('rev-parse', `${ref}:pnpm-lock.yaml`);
  if (lock !== installedLock) { spawnSync('npx', ['-y', 'pnpm@9.15.4', 'install', '--frozen-lockfile', '--prefer-offline'], { cwd: wt, stdio: 'ignore' }); installedLock = lock; }
}
function vitest(files) {
  const apps = [...new Set(files.map((f) => f.split('/')[1]))];
  if (!files.length) return { code: null, note: 'vitest 대상 파일 없음' };
  const agg = { code: 0, passed: 0, failed: 0, total: 0, suitesFailed: 0 };
  for (const app of apps) { const x = vitestApp(app, files.filter((f) => f.split('/')[1] === app)); agg.code ||= x.code; for (const k of ['passed','failed','total','suitesFailed']) agg[k] += x[k] ?? 0; if (x.note) agg.note = x.note; if (x.tail) agg.tail = x.tail; }
  return agg;
}
function vitestApp(app, byApp) {
  const r = spawnSync('npx', ['vitest', 'run', '--reporter=json', ...byApp.map((f) => f.replace(`apps/${app}/`, ''))],
    { cwd: `${wt}/apps/${app}`, encoding: 'utf8', timeout: 240000, env: { ...process.env, VITE_SUPABASE_URL: 'http://127.0.0.1:54321', VITE_SUPABASE_ANON_KEY: 'x' } });
  let j; try { j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))); } catch { return { code: r.status, note: 'json 파싱 실패', tail: (r.stderr || '').slice(-300) }; }
  return { code: r.status, passed: j.numPassedTests, failed: j.numFailedTests, total: j.numTotalTests, suitesFailed: j.numFailedTestSuites };
}
const out = [];
for (const sha of shas) {
  const title = git('log', '-1', '--format=%s', sha);
  const files = git('diff', '--name-only', `${sha}^`, sha).split('\n');
  const alive = new Set(git('diff', '--name-only', '--diff-filter=AM', `${sha}^`, sha).split('\n'));
  const c = classify(title, files);
  const row = { sha: sha.slice(0, 8), title: title.slice(0, 60), files: files.length, ...c };
  const tests = c.tests.filter((t) => isVitest(t) && alive.has(t));
  row.unsupportedTests = c.tests.filter((t) => !isVitest(t));
  if (c.type === 'behavior' || c.type === 'refactor') {
    // head
    checkout(sha);
    row.head = vitest(tests);
    // base 소스 + head 테스트 (red 확인). 리팩터링은 base의 기존 테스트 그대로.
    checkout(`${sha}^`);
    if (c.type === 'behavior') for (const t of tests) { try { git('checkout', sha, '--', t); } catch {} }
    row.base = vitest(tests);
    git('checkout', '-qf', `${sha}^`); git('reset', '-q', '--hard');
    row.vitestFiles = tests.length;
  }
  out.push(row); console.error(JSON.stringify(row));
}
console.log(JSON.stringify(out, null, 1));
