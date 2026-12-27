// 프로덕션 코드와 테스트가 함께 지키는 표준 규칙. 메인 config와 테스트 config가 같은 출처를 쓴다.
export const PROJECT_RULES = {
  // --- TypeScript ---
  '@typescript-eslint/no-explicit-any': 'warn',
  '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
  '@typescript-eslint/no-empty-function': 'warn',
  '@typescript-eslint/ban-ts-comment': 'warn',
  '@typescript-eslint/consistent-type-imports': ['warn', { prefer: 'type-imports' }],

  // Disable overly strict rules inherited from recommendedTypeChecked
  '@typescript-eslint/no-unsafe-assignment': 'off',
  '@typescript-eslint/no-unsafe-member-access': 'off',
  '@typescript-eslint/no-unsafe-argument': 'off',
  '@typescript-eslint/no-unsafe-return': 'off',
  '@typescript-eslint/no-unsafe-call': 'off',
  '@typescript-eslint/no-unsafe-enum-comparison': 'off',
  '@typescript-eslint/restrict-template-expressions': 'off',
  '@typescript-eslint/require-await': 'off',
  '@typescript-eslint/only-throw-error': 'off',
  '@typescript-eslint/no-unnecessary-type-assertion': 'off',

  // Tier 1: Promise safety (catches real bugs)
  '@typescript-eslint/no-floating-promises': 'warn',
  '@typescript-eslint/no-misused-promises': ['warn', { checksVoidReturn: { attributes: false } }],

  // Tier 2: Type discipline
  '@typescript-eslint/consistent-type-definitions': ['warn', 'interface'],
  '@typescript-eslint/no-non-null-assertion': 'warn',

  // --- React ---
  'react/prop-types': 'off',
  'react/no-array-index-key': 'warn',
  'react/jsx-no-useless-fragment': 'warn',
  'react/self-closing-comp': 'warn',

  // React Hooks
  'react-hooks/exhaustive-deps': 'warn',

  // --- Code quality: catches SonarQube issues at dev time ---
  'no-nested-ternary': 'warn',
  'no-lonely-if': 'warn',
  eqeqeq: ['warn', 'always'],
  'no-console': ['warn', { allow: ['warn', 'error'] }],
  'no-duplicate-imports': 'warn',
  'no-var': 'error',
  'prefer-const': 'warn',

  // Tier 1: AI code guardrails
  complexity: ['warn', { max: 10 }],
  'max-lines-per-function': ['warn', { max: 50, skipBlankLines: true, skipComments: true }],
  'no-param-reassign': ['warn', { props: false }],

  // Tier 2: Readability
  'no-else-return': 'warn',
  'prefer-template': 'warn',
};
