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
