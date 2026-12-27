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
