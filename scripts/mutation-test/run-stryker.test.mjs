import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { restoreInterruptedRun } from './run-stryker.mjs';

test('끊긴 이전 실행이 남긴 변이 소스를 백업으로 되돌리고 작업 폴더를 지운다', () => {
  const root = mkdtempSync(join(tmpdir(), 'mutation-restore-'));
  try {
    const source = join(root, 'a.ts');
    const workDir = join(root, '.mutation-test');
    mkdirSync(workDir);
    writeFileSync(source, 'mutated');
    writeFileSync(join(workDir, 'originals.json'), JSON.stringify([[source, 'original']]));
    restoreInterruptedRun(workDir);
    assert.equal(readFileSync(source, 'utf8'), 'original');
    assert.equal(existsSync(workDir), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('이전 실행 흔적이 없으면 아무것도 건드리지 않는다', () => {
  const root = mkdtempSync(join(tmpdir(), 'mutation-restore-'));
  try {
    const source = join(root, 'a.ts');
    writeFileSync(source, 'untouched');
    restoreInterruptedRun(join(root, '.mutation-test'));
    assert.equal(readFileSync(source, 'utf8'), 'untouched');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
