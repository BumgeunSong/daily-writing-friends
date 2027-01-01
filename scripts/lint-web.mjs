// ESLint 캐시는 해석된 config와 lint 대상 파일 내용만 검증한다. 로컬 규칙 구현, tsconfig,
// 플러그인 버전이 바뀌어도 옛 결과를 재사용할 수 있으므로 그 파일들의 지문을 캐시 경로에 넣는다.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const webDir = join(root, 'apps/web');
const cacheRoot = join(webDir, 'node_modules/.cache/eslint');

function fingerprintInputs() {
  const localRules = readdirSync(join(root, 'eslint-local-rules'))
    .filter((name) => name.endsWith('.js') && !name.endsWith('.test.js'))
    .map((name) => join(root, 'eslint-local-rules', name));
  const webConfigs = readdirSync(webDir)
    .filter((name) => /^eslint.*\.js$/.test(name) || /^tsconfig.*\.json$/.test(name))
    .map((name) => join(webDir, name));
  return [...localRules, ...webConfigs, join(root, 'pnpm-lock.yaml')];
}

const hash = createHash('sha256');
for (const file of fingerprintInputs().sort()) {
  hash.update(relative(root, file)).update('\0');
  hash.update(readFileSync(file)).update('\0');
}
const fingerprint = hash.digest('hex');
const cacheDir = join(cacheRoot, fingerprint);

mkdirSync(cacheRoot, { recursive: true });
for (const name of readdirSync(cacheRoot)) {
  if (name !== fingerprint) rmSync(join(cacheRoot, name), { recursive: true, force: true });
}
mkdirSync(cacheDir, { recursive: true });

const result = spawnSync(
  join(webDir, 'node_modules/.bin/eslint'),
  [
    '--cache',
    '--cache-strategy',
    'content',
    '--cache-location',
    join(cacheDir, '.eslintcache'),
    'src/**/*.{js,jsx,ts,tsx}',
  ],
  { cwd: webDir, stdio: 'inherit' },
);
if (result.error) throw result.error;
process.exit(result.status ?? 1);
