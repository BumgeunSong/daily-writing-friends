import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { webDir } from './lint-probe.mjs';

const doublesDir = resolve(webDir, 'src/test/doubles');
const CALL_RECORD_ACCESS = /\.mock\.(calls|results|contexts|instances|invocationCallOrder)\b|\bgetCalls\b|\bmockCalls\b|\bcalls\s*[:(]/;

const doubleSources = () =>
  readdirSync(doublesDir)
    .filter((name) => name.endsWith('.ts') && !name.includes('.test.'))
    .map((name) => ({ name, source: readFileSync(resolve(doublesDir, name), 'utf8') }));

test('공인 double은 호출 기록 접근을 열지 않는다', () => {
  const exposing = doubleSources().filter(({ source }) => CALL_RECORD_ACCESS.test(source));
  assert.deepEqual(exposing.map(({ name }) => name), []);
});

test('호출 기록 접근 탐지는 노출 모양을 잡는다', () => {
  for (const exposure of ['spy.mock.calls', 'readonly calls: unknown[]', 'getCalls()', 'calls: () => []']) {
    assert.ok(CALL_RECORD_ACCESS.test(exposure), exposure);
  }
  assert.ok(!CALL_RECORD_ACCESS.test('readonly sentEvents: readonly SentEvent[];'));
});
