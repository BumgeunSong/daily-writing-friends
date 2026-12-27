import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ESLint } from 'eslint';
import { resolve } from 'node:path';
import { webDir } from './lint-probe.mjs';
import { REQUIRED_TEST_RULES } from '../../apps/web/eslint.test-required-rules.js';

const probePath = resolve(webDir, 'src/test/tier-separation.test.ts');
const baseline = JSON.parse(readFileSync(new URL('./baseline.json', import.meta.url), 'utf8'));

async function resolvedRules() {
  const eslint = new ESLint({ cwd: webDir, overrideConfigFile: resolve(webDir, 'eslint.test.config.js') });
  const { rules } = await eslint.calculateConfigForFile(probePath);
  return rules;
}

const isEnabled = (setting) => {
  const severity = Array.isArray(setting) ? setting[0] : setting;
  return severity !== undefined && severity !== 0 && severity !== 'off';
};

const disabledAmong = (names, rules) => names.filter((name) => !isEnabled(rules[name]));

test('핵심 테스트 규칙은 해석된 설정에 켜져 있다', async () => {
  assert.deepEqual(disabledAmong(REQUIRED_TEST_RULES, await resolvedRules()), []);
});

test('기준선에 담긴 규칙은 해석된 설정에 켜져 있다', async () => {
  assert.deepEqual(disabledAmong(Object.keys(baseline), await resolvedRules()), []);
});

test('규칙을 끄면 켜짐 검사가 잡는다', () => {
  assert.deepEqual(disabledAmong(['a', 'b', 'c'], { a: [2], b: 'off', c: [0, {}] }), ['b', 'c']);
  assert.deepEqual(disabledAmong(['a'], {}), ['a']);
});
