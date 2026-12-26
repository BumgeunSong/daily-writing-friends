import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import prettier from 'eslint-config-prettier';
import { PROJECT_BOUNDARY_CONFIGS } from './eslint.project-boundaries.js';
import { TEST_FILE_GLOBS } from './eslint.test-scope.js';

export default tseslint.config(
  // Global ignores
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'build/**',
      '*.config.js',
      '*.config.ts',
      // Supabase-generated schema types (regenerated via `pnpm db:types`); never hand-edited.
      'src/shared/external/database.types.ts',
      // 테스트 영역은 eslint.test.config.js가 따로 본다.
      ...TEST_FILE_GLOBS,
    ],
  },

  // Base recommended rules
  js.configs.recommended,

  // TypeScript (type-checked for promise rules)
  ...tseslint.configs.recommendedTypeChecked,

  // TypeScript parser options for type-checked rules
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // React
  {
    ...react.configs.flat.recommended,
    settings: {
      react: { version: 'detect' },
    },
  },
  react.configs.flat['jsx-runtime'],

  // React Hooks
  {
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },

  // Accessibility
  jsxA11y.flatConfigs.recommended,

  // Prettier (must be last among extends — disables formatting rules)
  prettier,

  ...PROJECT_BOUNDARY_CONFIGS,


  // Boundary JSON parsing goes through the parseJson reader util (narrow with a
  // guard, don't cast). JSON.parse of untrusted strings is confined to that module.
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/shared/lib/parseJson.ts'],
    rules: {
      'no-restricted-syntax': ['error', {
        selector: "CallExpression[callee.object.name='JSON'][callee.property.name='parse']",
        message:
          '신뢰할 수 없는 문자열의 JSON.parse는 shared/lib/parseJson.ts(parseJson/parseJsonUnknown)를 통해 가드로 좁혀 쓰세요.',
      }],
    },
  },
);
