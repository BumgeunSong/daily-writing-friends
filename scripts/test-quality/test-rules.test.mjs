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
  assert.ok(!(await ruleIdsFor(code, 'src/test/doubles/fakeEnv.ts')).includes('no-restricted-syntax'));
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

test('호출 횟수, 호출 인자, 약한 단언은 기준선에 세는 규칙에 걸린다', async () => {
  const matchers = ['toHaveBeenCalledTimes(1)', 'toHaveBeenCalledOnce()', 'toHaveBeenCalledWith(1)', 'toBeTruthy()', 'toBeDefined()'];
  for (const matcher of matchers) {
    const code = `it('a', () => { expect(1).${matcher}; });`;
    assert.ok((await ruleIdsFor(code)).includes('vitest/no-restricted-matchers'), matcher);
  }
  assert.ok(!(await ruleIdsFor("it('a', () => { expect(1).toBe(1); });")).includes('vitest/no-restricted-matchers'));
});

test('가짜 입력의 as unknown as와 as any는 잡고 일반 단언은 통과시킨다', async () => {
  const fakeInput = "it('a', () => { const v = { id: 1 } as unknown as { id: string }; expect(v.id).toBe('1'); });";
  const anyCast = "it('a', () => { const v = { id: 1 } as any; expect(v.id).toBe(1); });";
  const plainCast = "it('a', () => { const v = { id: 1 } as { id: number }; expect(v.id).toBe(1); });";
  assert.ok((await ruleIdsFor(fakeInput)).includes('no-restricted-syntax'));
  assert.ok((await ruleIdsFor(anyCast)).includes('@typescript-eslint/no-explicit-any'));
  assert.ok(!(await ruleIdsFor(plainCast)).includes('no-restricted-syntax'));
});

test('as unknown as의 우회 모양도 잡는다', async () => {
  const bypasses = ['<number><unknown>{}', '<number>({} as unknown)', '({} as unknown satisfies unknown) as number', '({} as unknown)! as number'];
  for (const expression of bypasses) {
    assert.ok((await ruleIdsFor(`it('a', () => { const v = ${expression}; expect(v).toBe(1); });`)).includes('no-restricted-syntax'), expression);
  }
});

test('ByTestId 질의는 모든 변형과 호출 방식을 잡고 role 질의는 통과시킨다', async () => {
  const header = "import { screen } from '@testing-library/react';\n";
  const queries = ['getByTestId', 'queryByTestId', 'findByTestId', 'getAllByTestId', 'queryAllByTestId', 'findAllByTestId'];
  for (const query of queries) {
    const code = `${header}it('a', async () => { await screen.${query}('x'); });`;
    assert.ok((await ruleIdsFor(code)).includes('no-restricted-syntax'), query);
  }
  const destructured = "it('a', () => { const { getByTestId } = render(); getByTestId('x'); });";
  assert.ok((await ruleIdsFor(destructured)).includes('no-restricted-syntax'));
  const byRole = `${header}it('a', () => { screen.getByRole('button'); });`;
  assert.ok(!(await ruleIdsFor(byRole)).includes('no-restricted-syntax'));
});

test('공인 double 경로에서도 가짜 입력과 ByTestId도 잡는다', async () => {
  const doubleFile = 'src/test/doubles/fakeEnv.ts';
  const fakeInput = 'export const f = () => ({}) as unknown as string;';
  const byTestId = "export const f = (s: { getByTestId: (id: string) => void }) => s.getByTestId('x');";
  assert.ok((await ruleIdsFor(fakeInput, doubleFile)).includes('no-restricted-syntax'));
  assert.ok((await ruleIdsFor(byTestId, doubleFile)).includes('no-restricted-syntax'));
});

test('ByTestId는 이유를 적은 disable로만 쓸 수 있다', async () => {
  const described = "// eslint-disable-next-line no-restricted-syntax -- 접근성 트리에 없는 캔버스\nconst a = (s: { getByTestId: (id: string) => void }) => s.getByTestId('x');\nexport { a };";
  assert.ok(!(await ruleIdsFor(described)).includes('no-restricted-syntax'));
});

test('모듈 최상위 객체 상수의 spread는 잡고 테스트 안의 입력은 통과시킨다', async () => {
  const shared = "const BASE = { id: 1 };\nit('a', () => { const v = { ...BASE, name: 'x' }; expect(v.id).toBe(1); });";
  const inline = "it('a', () => { const v = { id: 1, name: 'x' }; expect(v.id).toBe(1); });";
  const local = "it('a', () => { const base = { id: 1 }; const v = { ...base, name: 'x' }; expect(v.id).toBe(1); });";
  assert.ok((await ruleIdsFor(shared)).includes('local/no-shared-spread-in-test'));
  assert.ok(!(await ruleIdsFor(inline)).includes('local/no-shared-spread-in-test'));
  assert.ok(!(await ruleIdsFor(local)).includes('local/no-shared-spread-in-test'));
});

test('공인 double 경로의 공유 상수 spread도 잡는다', async () => {
  const code = 'const BASE = { id: 1 };\nexport const make = () => ({ ...BASE });';
  assert.ok((await ruleIdsFor(code, 'src/test/doubles/fakeEnv.ts')).includes('local/no-shared-spread-in-test'));
});

const INTEGRATION_FILE = 'src/board/components/RecentPostCardList.integration.test.tsx';
const INTEGRATION_FILE_IN_TEST_DIR = 'src/test/infra.integration.test.tsx';
const sleepCases = [
  "it('a', async () => { await new Promise((r) => setTimeout(r, 400)); });",
  "it('a', async () => { await new Promise((resolve) => window.setTimeout(resolve, 0)); });",
  "it('a', async () => { await new Promise((resolve) => { globalThis.setTimeout(resolve, 10); }); });",
];

test('실제 sleep은 모든 모양을 잡고 fake timers와 waitFor는 통과시킨다', async () => {
  for (const code of sleepCases) {
    assert.ok((await ruleIdsFor(code)).includes('no-restricted-syntax'), code);
  }
  const fakeTimers = "import { vi } from 'vitest';\nit('a', async () => { await vi.advanceTimersByTimeAsync(400); });";
  const polled = "import { waitFor } from '@testing-library/react';\nit('a', async () => { await waitFor(() => expect(1).toBe(1)); });";
  const bareTimer = "it('a', () => { setTimeout(() => {}, 10); });";
  assert.ok(!(await ruleIdsFor(polled)).includes('no-restricted-syntax'));
  assert.ok(!(await ruleIdsFor(bareTimer)).includes('no-restricted-syntax'));
  assert.equal((await ruleIdsFor(fakeTimers)).filter((id) => id === 'no-restricted-syntax').length, 2);
});

test('실제 sleep은 integration 파일에서도 잡는다', async () => {
  assert.ok((await ruleIdsFor(sleepCases[0], INTEGRATION_FILE)).includes('no-restricted-syntax'));
});

test('개별 timeout 상향은 옵션 객체와 세 번째 인자 모두 잡고 이유를 적은 disable만 통과시킨다', async () => {
  const header = "import { screen, waitFor } from '@testing-library/react';\n";
  const raised = [
    `${header}it('a', async () => { await screen.findByText('x', undefined, { timeout: 5000 }); });`,
    `${header}it('a', async () => { await waitFor(() => expect(1).toBe(1), { timeout: 8000 }); });`,
    "describe('a', { timeout: 20000 }, () => { it('b', () => { expect(1).toBe(1); }); });",
    "it('a', () => { expect(1).toBe(1); }, 20000);",
    "it.skip('a', () => { expect(1).toBe(1); }, 20000);",
    "beforeEach(() => {}, 20000);",
    "afterEach(() => {}, 20000);",
    "beforeAll(() => {}, 20000);",
    "afterAll(() => {}, 20000);",
    "test('a', () => { expect(1).toBe(1); }, 20000);",
    "describe.skip('a', () => {}, 20000);",
    "export default { testTimeout: 20000 };",
  ];
  for (const code of raised) {
    assert.ok((await ruleIdsFor(code)).includes('no-restricted-syntax'), code);
  }
  const described = "// eslint-disable-next-line no-restricted-syntax -- 실제 브라우저 폰트 로드를 기다린다\nconst OPTIONS = { timeout: 8000 };\nexport { OPTIONS };";
  assert.ok(!(await ruleIdsFor(described)).includes('no-restricted-syntax'));
  const named = "it('a', () => { expect(1).toBe(1); });";
  assert.ok(!(await ruleIdsFor(named)).includes('no-restricted-syntax'));
});

test('msw를 쓰는 테스트 파일은 integration 접미사가 아니면 잡는다', async () => {
  const imports = [
    "import { http } from 'msw';\nit('a', () => { expect(http).toBe(http); });",
    "import { setupServer } from 'msw/node';\nit('a', () => { expect(setupServer).toBe(setupServer); });",
    "import { server } from '@/test/msw/server';\nit('a', () => { expect(server).toBe(server); });",
    "import { handlers } from '../test/msw/handlers';\nit('a', () => { expect(handlers).toBe(handlers); });",
    "it('a', async () => { const { http } = await import('msw'); expect(http).toBe(http); });",
    "export { http } from 'msw';\nit('a', () => { expect(1).toBe(1); });",
    "export * from 'msw/node';\nit('a', () => { expect(1).toBe(1); });",
  ];
  for (const code of imports) {
    assert.ok((await ruleIdsFor(code)).includes('no-restricted-syntax'), code);
    assert.ok((await ruleIdsFor(code, 'src/test/tier-separation.test.ts')).includes('no-restricted-syntax'), code);
    assert.ok(!(await ruleIdsFor(code, INTEGRATION_FILE)).includes('no-restricted-syntax'), code);
    assert.ok(!(await ruleIdsFor(code, INTEGRATION_FILE_IN_TEST_DIR)).includes('no-restricted-syntax'), code);
  }
});

test('msw 이름이 든 다른 경로는 msw 규칙에 걸리지 않는다', async () => {
  const lookalikes = "import { x } from '@/shared/mswitch';\nimport { y } from 'msw-like';\nit('a', () => { expect(x).toBe(y); });";
  assert.ok(!(await ruleIdsFor(lookalikes)).includes('no-restricted-syntax'));
});

test('msw 규칙이 걸린 블록에서도 raw vi는 계속 잡는다', async () => {
  const code = "import { vi } from 'vitest';\nit('a', () => { vi.fn(); });";
  assert.equal((await ruleIdsFor(code)).filter((id) => id === 'no-restricted-syntax').length, 2);
});

test('setup과 msw 헬퍼는 msw를 import해도 통과한다', async () => {
  const code = "import { server } from './test/msw/server';\nexport const s = server;";
  assert.ok(!(await ruleIdsFor(code, 'src/setupTest.integration.ts')).includes('no-restricted-syntax'));
  assert.ok(!(await ruleIdsFor("import { setupServer } from 'msw/node';\nexport const s = setupServer;", 'src/test/msw/server.ts')).includes('no-restricted-syntax'));
});
