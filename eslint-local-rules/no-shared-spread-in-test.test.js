import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import rule from './no-shared-spread-in-test.js';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: { parser: tseslint.parser, ecmaVersion: 2022, sourceType: 'module' },
});

const sharedSpread = { messageId: 'sharedSpread' };

ruleTester.run('no-shared-spread-in-test', rule, {
  valid: [
    "it('a', () => { const input = { id: 1 }; const merged = { ...input, name: 'x' }; });",
    "const make = (id) => ({ id, name: 'x' });\nit('a', () => { const v = { ...make(1), name: 'y' }; });",
    "import { BASE } from './fixtures';\nit('a', () => { const v = { ...BASE, name: 'y' }; });",
    "const BASE = { id: 1 };\nit('a', () => { const v = { id: 1, name: 'y' }; });",
    "const BASE = { id: 1 };\nit('a', () => { const BASE = { id: 2 }; const v = { ...BASE }; });",
    "const items = [1, 2];\nit('a', () => { const v = [...items]; });",
    "const BASE = { id: 1 };\nit('a', () => { const v = { ...BASE.nested }; });",
    "let base = { id: 1 };\nit('a', () => { const v = { ...base }; });",
    "const { inner } = { inner: { id: 1 } };\nit('a', () => { const v = { ...inner }; });",
    "const fromFactory = createInput();\nit('a', () => { const v = { ...fromFactory }; });",
  ],
  invalid: [
    { code: "const BASE = { id: 1 };\nit('a', () => { const v = { ...BASE, name: 'y' }; });", errors: [sharedSpread] },
    { code: "export const BASE = { id: 1 };\nit('a', () => { const v = { ...BASE }; });", errors: [sharedSpread] },
    { code: "const BASE = { id: 1 } as const;\nit('a', () => { const v = { ...BASE }; });", errors: [sharedSpread] },
    { code: "const BASE = { id: 1 } satisfies Input;\nit('a', () => { const v = { ...BASE }; });", errors: [sharedSpread] },
    { code: "const BASE: Input = { id: 1 };\nfunction build() { return { ...BASE, name: 'y' }; }", errors: [sharedSpread] },
    { code: "const BASE = { id: 1 };\nconst OTHER = { ...BASE, name: 'y' };", errors: [sharedSpread] },
    { code: "const BASE = { id: 1 };\nit('a', () => { const v = { ...(BASE as Input) }; });", errors: [sharedSpread] },
    { code: "const BASE = { id: 1 };\nit('a', () => { const v = { ...BASE! }; });", errors: [sharedSpread] },
    { code: "const A = { id: 1 };\nconst B = { name: 'x' };\nit('a', () => { const v = { ...A, ...B }; });", errors: [sharedSpread, sharedSpread] },
  ],
});
