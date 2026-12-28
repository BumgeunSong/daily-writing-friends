import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ruleIdsFor } from './lint-probe.mjs';

test('fireEvent은 잡고 userEvent는 통과시킨다', async () => {
  const withFireEvent = "import { fireEvent } from '@testing-library/react';\nit('a', () => { fireEvent.click(document.body); });";
  const withUserEvent = "import userEvent from '@testing-library/user-event';\nit('a', async () => { await userEvent.click(document.body); });";
  assert.ok((await ruleIdsFor(withFireEvent)).includes('testing-library/prefer-user-event'));
  assert.ok(!(await ruleIdsFor(withUserEvent)).includes('testing-library/prefer-user-event'));
});

test('프로덕션 경계 규칙은 테스트에서도 켜져 있다', async () => {
  const rawSupabaseImport = "import { getSupabaseClient } from '@/shared/external/supabaseClient';\nit('a', () => { getSupabaseClient(); });";
  assert.ok((await ruleIdsFor(rawSupabaseImport)).includes('no-restricted-imports'));
});

test('이유 없는 eslint-disable은 잡는다', async () => {
  const bare = "// eslint-disable-next-line no-console\nconsole.log(1);";
  const described = "// eslint-disable-next-line no-console -- 디버깅 출력 확인용\nconsole.log(1);";
  assert.ok((await ruleIdsFor(bare)).includes('@eslint-community/eslint-comments/require-description'));
  assert.ok(!(await ruleIdsFor(described)).includes('@eslint-community/eslint-comments/require-description'));
});

const bodyOf = (lines) => Array.from({ length: lines }, (_, i) => `  const v${i} = ${i};`).join('\n');

test('긴 헬퍼 함수는 잡고 임계값 안의 함수는 통과시킨다', async () => {
  const tooLong = `function buildHelper() {\n${bodyOf(160)}\n}`;
  const withinLimit = `function buildHelper() {\n${bodyOf(100)}\n}`;
  assert.ok((await ruleIdsFor(tooLong)).includes('max-lines-per-function'));
  assert.ok(!(await ruleIdsFor(withinLimit)).includes('max-lines-per-function'));
});

test('이유와 함께 끈 규칙은 실제로 꺼져 있다', async () => {
  const renderNaming = "import { render } from '@testing-library/react';\nit('a', () => { const user = render(null); expect(user).toBeTruthy(); });";
  assert.ok(!(await ruleIdsFor(renderNaming)).includes('testing-library/render-result-naming-convention'));
});

test('테스트의 raw vi는 호출과 import 모두 잡는다', async () => {
  const called = "import { vi } from 'vitest';\nit('a', () => { vi.fn(); });";
  const ids = await ruleIdsFor(called);
  assert.equal(ids.filter((id) => id === 'no-restricted-syntax').length, 2);
  assert.ok(!(await ruleIdsFor("it('a', () => { expect(1).toBe(1); });")).includes('no-restricted-syntax'));
});

test('공인 double 경로의 vi는 통과시킨다', async () => {
  const code = "import { vi } from 'vitest';\nexport const f = () => vi.fn();";
  assert.ok(!(await ruleIdsFor(code, 'src/test/doubles/fake.ts')).includes('no-restricted-syntax'));
  assert.ok(!(await ruleIdsFor(code, 'src/setupTest.ts')).includes('no-restricted-syntax'));
});

test('raw vi를 우회하는 모양도 잡는다', async () => {
  const bypasses = [
    "import * as vt from 'vitest';\nit('a', () => { vt.vi.fn(); });",
    "import vitest from 'vitest';\nit('a', () => { vitest.fn(); });",
    "import { vitest } from 'vitest';\nit('a', () => { vitest.fn(); });",
    "it('a', () => { const m = vi; m.fn(); });",
    "it('a', () => { const { fn } = vi; fn(); });",
    "it('a', () => { globalThis.vi.fn(); });",
    "it('a', () => { const { vi: v } = globalThis; v.fn(); });",
    "it('a', async () => { const { vi: v } = await import('vitest'); v.fn(); });",
    "it('a', () => { globalThis['vi'].fn(); });",
    "import { 'vi' as v } from 'vitest';\nit('a', () => { v.fn(); });",
  ];
  for (const code of bypasses) {
    assert.ok((await ruleIdsFor(code)).includes('no-restricted-syntax'), code);
  }
});

test('기다림 없는 부재 단언은 잡고 기다린 뒤의 부재 단언은 통과시킨다', async () => {
  const header = "import { screen } from '@testing-library/react';\n";
  const withoutWait = `${header}it('a', async () => { expect(screen.queryByText('x')).not.toBeInTheDocument(); });`;
  const afterWait = `${header}it('a', async () => { await screen.findByText('y'); expect(screen.queryByText('x')).not.toBeInTheDocument(); });`;
  assert.ok((await ruleIdsFor(withoutWait)).includes('local/await-before-absence-assertion'));
  assert.ok(!(await ruleIdsFor(afterWait)).includes('local/await-before-absence-assertion'));
});

test('테스트 본문의 조건문은 잡는다', async () => {
  const conditional = "it('a', () => { const v = Math.random(); if (v > 1) { expect(v).toBe(2); } });";
  const straight = "it('a', () => { const v = Math.random(); expect(v).toBeLessThan(1); });";
  assert.ok((await ruleIdsFor(conditional)).includes('vitest/no-conditional-in-test'));
  assert.ok(!(await ruleIdsFor(straight)).includes('vitest/no-conditional-in-test'));
  const conditionalTest = "if (process.env.CI) { it('a', () => { expect(1).toBe(1); }); }";
  assert.ok((await ruleIdsFor(conditionalTest)).includes('vitest/no-conditional-tests'));
});
