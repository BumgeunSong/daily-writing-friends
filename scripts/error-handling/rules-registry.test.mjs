import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const registry = JSON.parse(readFileSync(new URL('../../docs/error-handling-rules.json', import.meta.url), 'utf8'));
const config = readFileSync(new URL('../../apps/web/eslint.error-handling.config.js', import.meta.url), 'utf8');

test('규칙은 1부터 11까지 빠짐없이 있다', () => {
  assert.deepEqual(registry.rules.map((r) => r.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
});

test('모든 규칙에 판정 방법이 있고 의미 판단 규칙에는 판정 질문이 있다', () => {
  for (const rule of registry.rules) {
    assert.ok(rule.method, `규칙 ${rule.id}에 method가 없다`);
    if (rule.kind !== 'machine') assert.ok(rule.question, `규칙 ${rule.id}에 판정 질문이 없다`);
  }
});

test('기계 판정 규칙은 설정에 연결된 린트 규칙과 구현 파일이 있다', () => {
  for (const rule of registry.rules.filter((r) => r.kind === 'machine')) {
    const name = rule.lint.replace('local/', '');
    assert.ok(config.includes(`'${rule.lint}': ['error'`) || config.includes(`'${rule.lint}': 'error'`), `${rule.lint}가 설정에 없다`);
    assert.ok(existsSync(new URL(`../../eslint-local-rules/${name}.js`, import.meta.url)), `${name}.js가 없다`);
  }
});
