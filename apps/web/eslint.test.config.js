import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import prettier from 'eslint-config-prettier';
import testingLibrary from 'eslint-plugin-testing-library';
import vitest from '@vitest/eslint-plugin';
import eslintComments from '@eslint-community/eslint-plugin-eslint-comments';
import { PROJECT_BOUNDARY_CONFIGS } from './eslint.project-boundaries.js';
import { PROJECT_RULES } from './eslint.project-rules.js';
import { AUTHORIZED_DOUBLE_GLOBS, TEST_FILE_GLOBS } from './eslint.test-scope.js';
import { turnOffWithReasons } from './eslint.turn-off-with-reasons.js';

// 테스트 영역 전용 설정. 영역의 정의는 eslint.test-scope.js 한 곳이다.
// 프로덕션 표준 규칙(PROJECT_RULES)과 두 플러그인의 recommended를 켜고, 끈 규칙만 이유와 함께 아래에 적는다.
// 위반은 scripts/test-quality/baseline.json에 건수로 기록하고 늘면 실패시킨다.

/** 테스트 영역에서 끄는 규칙. 값은 끄는 이유다. 빈 이유는 config를 로드할 때 던진다. */
const RULES_TURNED_OFF_IN_TESTS = {
  'testing-library/render-result-naming-convention':
    '우리 render 헬퍼가 userEvent.setup() 결과를 user로 돌려주는 것을 이름만 보고 오탐하고, 버그를 막는 효과가 없다.',
};

/** describe 블록은 케이스 수만큼 길어진다. it 하나나 헬퍼가 이 줄 수를 넘으면 잡는다. */
const MAX_LINES_PER_TEST_FUNCTION = 150;

// fireEvent은 디스패치할 이벤트를 테스트가 직접 고르게 해서, 실제 조작이라면 함께 일어났을
// 포커스·키다운·pointer 이벤트를 조용히 빠뜨린다. 컴포넌트는 안 돌아가는데 테스트만 초록이 된다.
// prefer-user-event는 recommended에 없어서 메인 config에서 옮겨 왔다.
const TEST_RULE_OVERRIDES = {
  'testing-library/prefer-user-event': 'error',
  'local/await-before-absence-assertion': 'error',
  'vitest/no-conditional-in-test': 'error',
  'vitest/no-conditional-tests': 'error',
  'max-lines-per-function': ['warn', { max: MAX_LINES_PER_TEST_FUNCTION, skipBlankLines: true, skipComments: true }],
};

const RAW_VI_MESSAGE =
  '테스트에서 raw vi는 쓰지 않는다. 호출 횟수와 인자를 단언하면 구현에 묶인다. 서버는 msw로, 나머지는 src/test/doubles의 공인 double로 대체하고 결과는 화면으로 단언한다.';

/**
 * raw `vi` 금지. `vi`와 같은 객체인 `vitest`도 포함한다.
 * import 지점과 식별자 사용 지점을 모두 잡아, 별칭 import나 변수에 담기, 구조분해, namespace import로 우회하지 못하게 한다.
 * 공인 double 경로(AUTHORIZED_DOUBLE_GLOBS)는 이 설정에서 빠진다.
 */
const NO_RAW_VI = {
  files: TEST_FILE_GLOBS,
  ignores: AUTHORIZED_DOUBLE_GLOBS,
  rules: {
    'no-restricted-syntax': [
      'warn',
      { selector: ':matches(ImportSpecifier[imported.name=/^(vi|vitest)$/], ImportSpecifier[imported.value=/^(vi|vitest)$/])', message: RAW_VI_MESSAGE },
      {
        selector: ':matches(MemberExpression[computed=true] > Literal.property, ObjectPattern > Property > Literal.key)[value=/^(vi|vitest)$/]',
        message: RAW_VI_MESSAGE,
      },
      {
        selector: "ImportDeclaration[source.value='vitest'] > :matches(ImportNamespaceSpecifier, ImportDefaultSpecifier)",
        message: RAW_VI_MESSAGE,
      },
      {
        selector: 'Identifier[name=/^(vi|vitest)$/]:not(ImportSpecifier > Identifier):not(ObjectExpression > Property > Identifier.key)',
        message: RAW_VI_MESSAGE,
      },
    ],
  },
};

const configs = [
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  { languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } } },
  { ...react.configs.flat.recommended, settings: { react: { version: 'detect' } } },
  react.configs.flat['jsx-runtime'],
  { plugins: { 'react-hooks': reactHooks }, rules: reactHooks.configs.recommended.rules },
  jsxA11y.flatConfigs.recommended,
  prettier,
  testingLibrary.configs['flat/react'],
  vitest.configs.recommended,
  {
    // eslint-disable로 규칙을 끄면 구조의 이유 강제를 우회하므로, 쓰려면 이유(-- 이유)를 적게 한다.
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { '@eslint-community/eslint-comments': eslintComments },
    rules: {
      '@eslint-community/eslint-comments/require-description': 'error',
      '@eslint-community/eslint-comments/no-unlimited-disable': 'error',
    },
  },
  { rules: PROJECT_RULES },
  ...PROJECT_BOUNDARY_CONFIGS,
  { rules: TEST_RULE_OVERRIDES },
  { rules: turnOffWithReasons(RULES_TURNED_OFF_IN_TESTS) },
];

export default tseslint.config([...configs.map((config) => ({ ...config, files: TEST_FILE_GLOBS })), NO_RAW_VI]);
