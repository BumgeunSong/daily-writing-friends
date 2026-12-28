// 새 `it`이 든 테스트 파일에 대해 Stryker를 돌리고 분류 결과를 읽어 온다. 입출력 담당.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/** CI의 vitest 단계와 같은 값이다. 통합 테스트의 msw 핸들러가 이 주소를 가정한다. */
const TEST_ENV = { VITE_SUPABASE_URL: 'http://localhost:54321', VITE_SUPABASE_ANON_KEY: 'test-anon-key' };

const PLUGIN_PATH = fileURLToPath(new URL('./plan-reporter.mjs', import.meta.url));
const INTEGRATION_TEST = /\.integration\.test\.[jt]sx?$/;
export const MUTANT_CAP = 60;
const STRYKER_CONCURRENCY = 4;
const STRYKER_TIMEOUT_MS = 100_000;
const ORIGINALS_FILE = 'originals.json';

/** 변이를 넣기 전 첫 실행이나 설정이 실패했다. 대개 테스트 자체가 실패한 것이다. */
export class StrykerFailure extends Error {}

/** 이전 실행이 SIGKILL 등으로 죽어 변이된 소스가 남았으면 백업으로 되돌린다. */
export function restoreInterruptedRun(workDir) {
  const backup = join(workDir, ORIGINALS_FILE);
  if (existsSync(backup)) {
    for (const [file, source] of JSON.parse(readFileSync(backup, 'utf8'))) writeFileSync(file, source);
    console.warn('이전 mutation test가 중간에 끊겨 변이된 소스를 원래대로 되돌렸다.');
  }
  rmSync(workDir, { recursive: true, force: true });
}

/**
 * 끊긴 이전 실행을 먼저 되돌린 뒤에 원본을 읽고 백업한다. 순서가 거꾸로면 변이된 내용이 원본으로 기록된다.
 * @returns {[string, string][]} 파일과 원본 내용
 */
export function snapshotSources(workDir, sutFiles) {
  restoreInterruptedRun(workDir);
  const originals = sutFiles.map((file) => [file, readFileSync(file, 'utf8')]);
  mkdirSync(workDir, { recursive: true });
  writeFileSync(join(workDir, ORIGINALS_FILE), JSON.stringify(originals));
  return originals;
}

const vitestConfigSource = ({ include, setupFiles }) => `import { defineConfig } from 'vitest/config';
import base from '../vite.config';

export default defineConfig((env) => {
  const resolved = typeof base === 'function' ? base(env) : base;
  const { projects: _projects, ...test } = resolved.test;
  return { ...resolved, test: { ...test, environment: 'jsdom', include: ${JSON.stringify(include)}, setupFiles: ${JSON.stringify(setupFiles)} } };
});
`;

const setupFilesFor = (integration) => (integration ? ['./src/setupTest.ts', './src/setupTest.integration.ts'] : ['./src/setupTest.ts']);

/**
 * @param {{ repoRoot: string, testFile: string, sutFiles: string[], blocks: object[] }} input 모두 절대 경로
 * @returns 분류 결과. Stryker가 결과를 쓰지 못하면 던진다.
 */
export function runStryker({ repoRoot, testFile, sutFiles, blocks }) {
  const webRoot = join(repoRoot, 'apps/web');
  const workDir = join(webRoot, '.mutation-test');
  const originals = snapshotSources(workDir, sutFiles);
  const restoreSources = () => originals.forEach(([file, source]) => writeFileSync(file, source));
  const onSignal = () => { restoreSources(); process.exit(130); };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  const files = {
    vitest: join(workDir, 'vitest.config.ts'),
    stryker: join(workDir, 'stryker.json'),
    selection: join(workDir, 'selection.json'),
    result: join(workDir, 'result.json'),
  };
  try {
    writeFileSync(files.vitest, vitestConfigSource({ include: [relative(webRoot, testFile)], setupFiles: setupFilesFor(INTEGRATION_TEST.test(testFile)) }));
    writeFileSync(files.selection, JSON.stringify({ blocks, cap: MUTANT_CAP }));
    writeFileSync(files.stryker, JSON.stringify({
      testRunner: 'vitest',
      plugins: ['@stryker-mutator/vitest-runner', PLUGIN_PATH],
      vitest: { configFile: files.vitest, related: false },
      mutate: sutFiles.map((file) => relative(webRoot, file)),
      mutator: { excludedMutations: ['StringLiteral'] },
      coverageAnalysis: 'perTest',
      reporters: ['mutation-plan'],
      concurrency: STRYKER_CONCURRENCY,
      tempDirName: join(workDir, 'sandbox'),
      disableTypeChecks: '**',
      inPlace: true,
      logLevel: 'error',
    }));
    const run = spawnSync(join(repoRoot, 'node_modules/.bin/stryker'), ['run', files.stryker], {
      cwd: webRoot,
      encoding: 'utf8',
      timeout: STRYKER_TIMEOUT_MS,
      killSignal: 'SIGKILL',
      env: { ...process.env, ...TEST_ENV, MUTATION_SELECTION_FILE: files.selection, MUTATION_RESULT_FILE: files.result },
    });
    if (run.error?.code === 'ETIMEDOUT') throw new StrykerFailure(`mutation test가 ${STRYKER_TIMEOUT_MS / 1000}초 안에 끝나지 않았다.`);
    if (run.status !== 0) throw new StrykerFailure(`${[run.stdout, run.stderr].filter(Boolean).join('\n')}`);
    if (!existsSync(files.result)) throw new StrykerFailure('Stryker가 결과를 쓰지 않았다.');
    return JSON.parse(readFileSync(files.result, 'utf8'));
  } finally {
    restoreSources();
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    rmSync(workDir, { recursive: true, force: true });
  }
}
