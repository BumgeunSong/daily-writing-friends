import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import rule from './no-transition-all.js';

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    ecmaVersion: 2022,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

ruleTester.run('no-transition-all', rule, {
  valid: [
    { code: 'const c = "transition-colors duration-200";' },
    { code: 'const c = "transition-[transform,background-color]";' },
    { code: 'const c = "no-transition-allowed";' },
    { code: 'const c = `transition-shadow ${x}`;' },
  ],
  invalid: [
    { code: 'const c = "rounded transition-all duration-200";', errors: [{ messageId: 'noTransitionAll' }] },
    { code: 'const c = "hover:transition-all";', errors: [{ messageId: 'noTransitionAll' }] },
    { code: 'const c = <div className="transition-all" />;', errors: [{ messageId: 'noTransitionAll' }] },
    { code: 'const c = `p-2 transition-all ${x}`;', errors: [{ messageId: 'noTransitionAll' }] },
  ],
});
