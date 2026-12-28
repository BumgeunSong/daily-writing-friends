import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyResults, formatCounts, isPassing, selectMutants } from './select-mutants.mjs';

const FILE = '/repo/apps/web/src/a.test.ts';
const tests = [
  { id: 't1', fileName: FILE, line: 4 },
  { id: 't2', fileName: FILE, line: 9 },
  { id: 't3', fileName: '/repo/apps/web/src/other.test.ts', line: 4 },
];
const mutant = (id, line, coveredBy) => ({ id, fileName: '/repo/apps/web/src/a.ts', location: { start: { line, column: 1 } }, coveredBy });
const firstIt = { file: FILE, name: '첫째', startLine: 5, endLine: 8 };
const secondIt = { file: FILE, name: '둘째', startLine: 10, endLine: 14 };

test('새 it이 실행하는 변이만 고른다', () => {
  const mutants = [mutant('m1', 1, ['t1']), mutant('m2', 2, ['t2']), mutant('m3', 3, ['t3']), mutant('m4', 4, [])];
  const { selected, changedIts } = selectMutants({ tests, mutants, blocks: [firstIt], cap: 10 });
  assert.deepEqual(selected.map((m) => m.id), ['m1']);
  assert.deepEqual(changedIts[0].mutantIds, ['m1']);
});

test('줄이 같은 다른 파일의 테스트는 새 it으로 보지 않는다', () => {
  const { changedIts } = selectMutants({ tests, mutants: [mutant('m3', 3, ['t3'])], blocks: [firstIt], cap: 10 });
  assert.deepEqual(changedIts[0].testIds, ['t1']);
  assert.deepEqual(changedIts[0].mutantIds, []);
});

test('인접한 it의 변이는 섞이지 않는다', () => {
  const adjacent = { file: FILE, name: '바로 아래', startLine: 9, endLine: 12 };
  const { changedIts } = selectMutants({ tests, mutants: [mutant('m1', 1, ['t1']), mutant('m2', 2, ['t2'])], blocks: [firstIt, adjacent], cap: 10 });
  assert.deepEqual(changedIts.map((it) => it.mutantIds), [['m1'], ['m2']]);
});

test('상한을 넘으면 같은 간격으로 뽑고 같은 입력이면 같은 선택이다', () => {
  const mutants = Array.from({ length: 10 }, (_, i) => mutant(`m${i}`, i + 1, ['t1']));
  const first = selectMutants({ tests, mutants, blocks: [firstIt], cap: 4 });
  const second = selectMutants({ tests, mutants: [...mutants].reverse(), blocks: [firstIt], cap: 4 });
  assert.equal(first.selected.length, 4);
  assert.deepEqual(first.selected.map((m) => m.id), ['m0', 'm1', 'm4', 'm7']);
  assert.deepEqual(second.selected.map((m) => m.id), first.selected.map((m) => m.id));
  assert.equal(first.coveredTotal, 10);
});

test('같은 변이를 여러 새 it이 실행해도 한 번만 고른다', () => {
  const both = [mutant('m1', 1, ['t1', 't2'])];
  const { selected } = selectMutants({ tests, mutants: both, blocks: [firstIt, secondIt], cap: 10 });
  assert.equal(selected.length, 1);
});

test('죽은 변이와 살아남은 변이를 세고 변이를 하나도 실행하지 않은 it을 uncovered로 센다', () => {
  const changedIts = [{ name: '실행함', mutantIds: ['m1', 'm2', 'm3'] }, { name: '실행 안 함', mutantIds: [] }];
  const results = [
    { id: 'm1', status: 'Killed' },
    { id: 'm2', status: 'Timeout' },
    { id: 'm3', status: 'Survived' },
    { id: 'm9', status: 'Survived' },
  ];
  const summary = classifyResults({ changedIts, selectedIds: ['m1', 'm2', 'm3'], results });
  assert.deepEqual([summary.killed, summary.survived, summary.uncovered], [2, 1, 1]);
  assert.deepEqual(summary.survivors.map((r) => r.id), ['m3']);
  assert.deepEqual(summary.uncoveredIts, ['실행 안 함']);
});

test('survived나 uncovered가 있으면 통과가 아니다', () => {
  assert.equal(isPassing({ killed: 5, survived: 0, uncovered: 0 }), true);
  assert.equal(isPassing({ killed: 5, survived: 1, uncovered: 0 }), false);
  assert.equal(isPassing({ killed: 5, survived: 0, uncovered: 1 }), false);
});

test('PR 본문 증적 칸 형식으로 출력한다', () => {
  assert.equal(formatCounts({ killed: 3, survived: 0, uncovered: 1 }), 'killed 3, survived 0, uncovered 1');
});

test('시험하기로 한 변이의 결과를 받지 못하면 undecided로 세고 통과가 아니다', () => {
  const changedIts = [{ name: '실행함', mutantIds: ['m1', 'm2'] }];
  const summary = classifyResults({ changedIts, selectedIds: ['m1', 'm2'], results: [{ id: 'm1', status: 'Killed' }] });
  assert.equal(summary.undecided, 1);
  assert.equal(isPassing(summary), false);
  const ignored = classifyResults({ changedIts, selectedIds: ['m1', 'm2'], results: [{ id: 'm1', status: 'Killed' }, { id: 'm2', status: 'Ignored' }] });
  assert.equal(ignored.undecided, 1);
});

test('변이가 많은 it이 변이가 적은 it을 표본에서 밀어내지 못한다', () => {
  const many = Array.from({ length: 10 }, (_, i) => mutant(`a${i}`, i + 1, ['t1']));
  const few = mutant('b0', 50, ['t2']);
  const { selected } = selectMutants({ tests, mutants: [...many, few], blocks: [firstIt, secondIt], cap: 3 });
  assert.equal(selected.length, 3);
  assert.ok(selected.some((m) => m.id === 'b0'));
  assert.ok(selected.some((m) => m.id.startsWith('a')));
});

test('한 줄짜리 it도 자기 줄의 테스트로 찾는다', () => {
  const oneLine = { file: FILE, name: '한 줄', startLine: 5, endLine: 5 };
  const { changedIts } = selectMutants({ tests, mutants: [mutant('m1', 1, ['t1'])], blocks: [oneLine], cap: 10 });
  assert.deepEqual(changedIts[0].testIds, ['t1']);
});
