import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { addedLinesOf, changedItBlocks, isTestFilePath } from './changed-tests.mjs';

const ts = createRequire(import.meta.url)('typescript');

const SOURCE = `import { it, expect } from 'vitest';

describe('x', () => {
  it('첫째', () => {
    const v = 1;
    expect(v).toBe(1);
  });

  it('둘째', () => {
    const v = 2;
    expect(v).toBe(2);
  });

  test.each([1])('셋째 %s', (n) => {
    expect(n).toBe(1);
  });
});
`;

const blocksFor = (added) => changedItBlocks({ ts, source: SOURCE, file: 'x.test.ts', added }).map((b) => b.name);

test('단언이 추가된 it만 찾는다', () => {
  assert.deepEqual(blocksFor([{ line: 11, text: '    expect(v).toBe(2);' }]), ['둘째']);
});

test('단언이 아닌 줄이 추가된 it은 찾지 않는다', () => {
  assert.deepEqual(blocksFor([{ line: 10, text: '    const v = 2;' }]), []);
});

test('it 밖에 추가된 단언 줄은 어느 it도 아니다', () => {
  assert.deepEqual(blocksFor([{ line: 1, text: 'expect(0).toBe(0);' }]), []);
});

test('여러 it에 걸친 추가는 모두 찾고 test.each도 찾는다', () => {
  const added = [{ line: 6, text: '    expect(v).toBe(1);' }, { line: 15, text: '    expect(n).toBe(1);' }];
  assert.deepEqual(blocksFor(added), ['첫째', '셋째 %s']);
});

test('it의 시작과 끝 줄을 소스 줄 기준으로 돌려준다', () => {
  const [block] = changedItBlocks({ ts, source: SOURCE, file: 'x.test.ts', added: [{ line: 6, text: 'expect(v).toBe(1);' }] });
  assert.deepEqual([block.startLine, block.endLine], [4, 7]);
});

test('git diff -U0에서 추가된 줄 번호를 뽑는다', () => {
  const diff = ['diff --git a/a b/a', '--- a/a', '+++ b/a', '@@ -3,0 +4,2 @@', '+  expect(1).toBe(1);', '+  const x = 1;', '@@ -9 +11 @@', '-old', '+expect(2).toBe(2);'].join('\n');
  assert.deepEqual(addedLinesOf(diff), [
    { line: 4, text: '  expect(1).toBe(1);' },
    { line: 5, text: '  const x = 1;' },
    { line: 11, text: 'expect(2).toBe(2);' },
  ]);
});

test('테스트 파일 경로만 대상이다', () => {
  assert.equal(isTestFilePath('a/b.test.tsx'), true);
  assert.equal(isTestFilePath('a/b.integration.test.ts'), true);
  assert.equal(isTestFilePath('a/b.ts'), false);
  assert.equal(isTestFilePath('a/b.test.ts.snap'), false);
});
