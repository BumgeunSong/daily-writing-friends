import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateAdvisors } from './check.mjs';

const view = { name: 'security_definer_view', level: 'ERROR', cacheKey: 'view_a', detail: 'd' };
const fk = { name: 'unindexed_foreign_keys', level: 'INFO', cacheKey: 'fk_a', detail: 'd' };
const warn = { name: 'auth_rls_initplan', level: 'WARN', cacheKey: 'warn_a', detail: 'd' };
const unused = { name: 'unused_index', level: 'INFO', cacheKey: 'idx_a', detail: 'd' };

test('이유가 달린 allowlist에 있는 ERROR와 FK는 통과한다', () => {
  const result = evaluateAdvisors([view, fk, warn, unused], { view_a: '의도함', fk_a: '조회 경로 없음' });
  assert.deepEqual(result, { unexpected: [], reasonless: [], stale: [] });
});

test('allowlist에 없는 ERROR는 막는다', () => {
  assert.deepEqual(evaluateAdvisors([view], {}).unexpected, [view]);
});

test('allowlist에 없는 인덱스 없는 FK는 막는다', () => {
  assert.deepEqual(evaluateAdvisors([fk], {}).unexpected, [fk]);
});

test('WARN과 다른 INFO는 막지 않는다', () => {
  assert.deepEqual(evaluateAdvisors([warn, unused], {}).unexpected, []);
});

test('이유가 비었거나 공백뿐인 항목은 막는다', () => {
  assert.deepEqual(evaluateAdvisors([view, fk], { view_a: '', fk_a: '  ' }).reasonless, ['view_a', 'fk_a']);
});

test('더 이상 나오지 않는 항목은 막는다', () => {
  assert.deepEqual(evaluateAdvisors([], { gone: '예전 예외' }).stale, ['gone']);
});
