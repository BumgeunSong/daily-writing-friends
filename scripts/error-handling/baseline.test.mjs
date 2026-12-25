import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareToBaseline, countViolations, totalOf } from './baseline.mjs';

const RULE = 'local/no-swallowed-error';

test('countViolations는 규칙과 파일별로 세고 키를 정렬한다', () => {
  const results = [
    { filePath: '/w/src/b.ts', messages: [{ ruleId: RULE }, { ruleId: RULE }, { ruleId: 'other' }] },
    { filePath: '/w/src/a.ts', messages: [{ ruleId: RULE }, { ruleId: null }] },
  ];
  const counts = countViolations(results, [RULE], '/w');
  assert.deepEqual(counts, { [RULE]: { 'src/a.ts': 1, 'src/b.ts': 2 } });
  assert.deepEqual(Object.keys(counts[RULE]), ['src/a.ts', 'src/b.ts']);
  assert.equal(totalOf(counts), 3);
});

test('같은 입력은 같은 결과를 낸다', () => {
  const results = [{ filePath: '/w/src/a.ts', messages: [{ ruleId: RULE }] }];
  assert.deepEqual(countViolations(results, [RULE], '/w'), countViolations(results, [RULE], '/w'));
});

test('건수가 늘면 increases에 잡힌다', () => {
  const { increases } = compareToBaseline({ [RULE]: { 'src/a.ts': 1 } }, { [RULE]: { 'src/a.ts': 2 } });
  assert.deepEqual(increases, [{ rule: RULE, file: 'src/a.ts', before: 1, after: 2 }]);
});

test('기준선에 없는 새 파일의 위반은 늘어난 것으로 본다', () => {
  const { increases } = compareToBaseline({ [RULE]: { 'src/a.ts': 1 } }, { [RULE]: { 'src/a.ts': 1, 'src/new.ts': 1 } });
  assert.equal(increases.length, 1);
  assert.equal(increases[0].file, 'src/new.ts');
});

test('기준선에 없는 새 규칙의 위반도 늘어난 것으로 본다', () => {
  const { increases } = compareToBaseline({}, { [RULE]: { 'src/a.ts': 1 } });
  assert.equal(increases.length, 1);
});

test('건수가 줄면 decreases에 잡히고 실패 사유는 아니다', () => {
  const { increases, decreases } = compareToBaseline({ [RULE]: { 'src/a.ts': 2 } }, { [RULE]: {} });
  assert.equal(increases.length, 0);
  assert.deepEqual(decreases, [{ rule: RULE, file: 'src/a.ts', before: 2, after: 0 }]);
});

test('같으면 아무것도 보고하지 않는다', () => {
  const same = { [RULE]: { 'src/a.ts': 1 } };
  assert.deepEqual(compareToBaseline(same, same), { increases: [], decreases: [] });
});
