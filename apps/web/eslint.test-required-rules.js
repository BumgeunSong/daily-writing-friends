/** 테스트 영역의 해석된 설정에 켜져 있어야 하는 핵심 규칙. 기준선만으로는 규칙을 빼도 위반이 사라져 좋아 보인다. */
export const REQUIRED_TEST_RULES = [
  'local/await-before-absence-assertion',
  'vitest/no-conditional-in-test',
  'vitest/no-conditional-tests',
  'vitest/no-restricted-matchers',
  'local/no-shared-spread-in-test',
  '@typescript-eslint/no-explicit-any',
  'vitest/no-conditional-expect',
  'vitest/expect-expect',
  'testing-library/prefer-user-event',
  'testing-library/no-node-access',
  '@eslint-community/eslint-comments/require-description',
  '@eslint-community/eslint-comments/no-unlimited-disable',
  'no-restricted-imports',
  'local/enforce-feature-boundaries',
];
