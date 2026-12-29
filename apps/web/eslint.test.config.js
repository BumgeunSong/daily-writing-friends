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
import { AUTHORIZED_DOUBLE_GLOBS, INTEGRATION_TEST_GLOBS, TEST_FILE_GLOBS, TEST_FILE_ONLY_GLOBS } from './eslint.test-scope.js';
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

const CALL_COUNT_MESSAGE =
  '호출 횟수는 내부 구조를 고정한다. 합치거나 쪼개기만 해도 깨지고 버그에는 안 깨진다. 사용자가 관찰하는 결과(화면, msw가 받은 요청 본문)로 단언한다.';
const CALL_ARGS_MESSAGE =
  '호출 인자 단언은 외부 경계 호출일 때만 정당하다. 경계 호출이 아니면 화면이나 받은 요청 본문으로 단언한다.';
const WEAK_MATCHER_MESSAGE = '값의 모양을 보지 않는 단언은 틀린 값에도 통과한다. toBe, toEqual, toMatchObject로 기대 값을 적는다.';

/** 기준선에 세는 단언. toHaveBeenCalledWith는 금지가 아니라 계수 대상이다. */
const RESTRICTED_MATCHERS = {
  toHaveBeenCalledTimes: CALL_COUNT_MESSAGE,
  toHaveBeenCalledOnce: CALL_COUNT_MESSAGE,
  toHaveBeenCalledWith: CALL_ARGS_MESSAGE,
  toBeTruthy: WEAK_MATCHER_MESSAGE,
  toBeDefined: WEAK_MATCHER_MESSAGE,
};

const REAL_SLEEP_MESSAGE =
  '실제로 기다리는 테스트는 느리고, 기다린 시간이 짧으면 간헐 실패가 된다. findBy*나 waitFor로 조건을 기다리거나 fake timers로 시간을 앞당긴다.';
const TIMEOUT_RAISE_MESSAGE =
  '개별 timeout 상향은 느린 테스트를 숨긴다. 쓰려면 eslint-disable에 `-- 이유`로 왜 기본 시간이 모자란지 적는다.';
const MSW_OUTSIDE_INTEGRATION_MESSAGE =
  'msw를 쓰는 테스트는 *.integration.test.ts(x)여야 한다. unit 셋업에는 msw 서버가 없어 핸들러가 적용되지 않고 요청이 실제 네트워크로 나간다.';

const FAKE_INPUT_MESSAGE =
  '`as unknown as`는 프로덕션 타입이 바뀌어도 컴파일이 통과해 낡은 모양의 데이터로 테스트가 돈다. 타입을 따라가는 테스트용 팩토리로 만든다.';
const BY_TEST_ID_MESSAGE =
  '*ByTestId는 최후 수단이다. 역할과 이름(getByRole)으로 찾는다. 접근성 트리에 없는 요소만 이유를 적어 disable한다.';

/** 테스트 영역 전체에 적용되는 no-restricted-syntax 항목. 규칙 설정은 블록 사이에서 합쳐지지 않으므로 raw vi 블록도 이 목록을 함께 쓴다. */
const COMMON_RESTRICTED_SYNTAX = [
  {
    selector:
      ':matches(TSAsExpression, TSTypeAssertion) > :matches(TSSatisfiesExpression, TSNonNullExpression, TSAsExpression, TSTypeAssertion)[typeAnnotation.type="TSUnknownKeyword"], :matches(TSAsExpression, TSTypeAssertion) > :matches(TSSatisfiesExpression, TSNonNullExpression) > :matches(TSAsExpression, TSTypeAssertion)[typeAnnotation.type="TSUnknownKeyword"]',
    message: FAKE_INPUT_MESSAGE,
  },
  {
    selector: ':matches(CallExpression > Identifier.callee, CallExpression > MemberExpression.callee > Identifier.property)[name=/^(get|query|find)(All)?ByTestId$/]',
    message: BY_TEST_ID_MESSAGE,
  },
  {
    selector: "NewExpression[callee.name='Promise'] CallExpression:matches([callee.name='setTimeout'], [callee.property.name='setTimeout'])",
    message: REAL_SLEEP_MESSAGE,
  },
  {
    selector: "ObjectExpression > Property:matches([key.name='timeout'], [key.name='testTimeout'])",
    message: TIMEOUT_RAISE_MESSAGE,
  },
  {
    selector:
      ":matches(CallExpression[callee.name=/^(it|test|beforeEach|afterEach|beforeAll|afterAll)$/], CallExpression[callee.object.name=/^(it|test|describe)$/]) > Literal.arguments[raw=/^[0-9]/]",
    message: TIMEOUT_RAISE_MESSAGE,
  },
];

// fireEvent은 디스패치할 이벤트를 테스트가 직접 고르게 해서, 실제 조작이라면 함께 일어났을
// 포커스·키다운·pointer 이벤트를 조용히 빠뜨린다. 컴포넌트는 안 돌아가는데 테스트만 초록이 된다.
// prefer-user-event는 recommended에 없어서 메인 config에서 옮겨 왔다.
const TEST_RULE_OVERRIDES = {
  'testing-library/prefer-user-event': 'error',
  'local/await-before-absence-assertion': 'error',
  'vitest/no-conditional-in-test': 'error',
  'vitest/no-conditional-tests': 'error',
  'vitest/no-restricted-matchers': ['warn', RESTRICTED_MATCHERS],
  'local/no-shared-spread-in-test': 'warn',
  'max-lines-per-function': ['warn', { max: MAX_LINES_PER_TEST_FUNCTION, skipBlankLines: true, skipComments: true }],
};

const RAW_VI_MESSAGE =
  '테스트에서 raw vi는 쓰지 않는다. 호출 횟수와 인자를 단언하면 구현에 묶인다. 서버는 msw로, 나머지는 src/test/doubles의 공인 double로 대체하고 결과는 화면으로 단언한다.';

/**
 * raw `vi` 금지. `vi`와 같은 객체인 `vitest`도 포함한다.
 * import 지점과 식별자 사용 지점을 모두 잡아, 별칭 import나 변수에 담기, 구조분해, namespace import로 우회하지 못하게 한다.
 * 공인 double 경로(AUTHORIZED_DOUBLE_GLOBS)는 이 설정에서 빠진다.
 */
const RAW_VI_RESTRICTED_SYNTAX = [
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
];

const MSW_OUTSIDE_INTEGRATION_SYNTAX = [
  {
    selector: ':matches(ImportDeclaration, ImportExpression, ExportNamedDeclaration, ExportAllDeclaration)[source.value=/(^|\\/)msw(\\/|$)/]',
    message: MSW_OUTSIDE_INTEGRATION_MESSAGE,
  },
];

const NO_RAW_VI = {
  files: TEST_FILE_GLOBS,
  ignores: AUTHORIZED_DOUBLE_GLOBS,
  rules: { 'no-restricted-syntax': ['warn', ...COMMON_RESTRICTED_SYNTAX, ...RAW_VI_RESTRICTED_SYNTAX] },
};

/**
 * msw를 쓰는 테스트 파일은 integration 접미사여야 한다. 규칙 설정은 블록 사이에서 합쳐지지 않으므로
 * 이 영역에 겹치는 항목(영역 공통, raw vi)을 함께 적는다.
 */
const MSW_ONLY_IN_INTEGRATION_TESTS = {
  files: TEST_FILE_ONLY_GLOBS,
  ignores: [...INTEGRATION_TEST_GLOBS, ...AUTHORIZED_DOUBLE_GLOBS],
  rules: { 'no-restricted-syntax': ['warn', ...COMMON_RESTRICTED_SYNTAX, ...RAW_VI_RESTRICTED_SYNTAX, ...MSW_OUTSIDE_INTEGRATION_SYNTAX] },
};

const MSW_ONLY_IN_INTEGRATION_TESTS_IN_DOUBLES = {
  files: ['src/test/**/*.{test,spec}.{ts,tsx}'],
  ignores: INTEGRATION_TEST_GLOBS,
  rules: { 'no-restricted-syntax': ['warn', ...COMMON_RESTRICTED_SYNTAX, ...MSW_OUTSIDE_INTEGRATION_SYNTAX] },
};

/** 공인 double 경로는 NO_RAW_VI에서 빠지므로, 영역 공통 항목을 따로 건다. */
const COMMON_RESTRICTED_SYNTAX_IN_DOUBLES = {
  files: AUTHORIZED_DOUBLE_GLOBS,
  rules: { 'no-restricted-syntax': ['warn', ...COMMON_RESTRICTED_SYNTAX] },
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

export default tseslint.config([...configs.map((config) => ({ ...config, files: TEST_FILE_GLOBS })), NO_RAW_VI, COMMON_RESTRICTED_SYNTAX_IN_DOUBLES, MSW_ONLY_IN_INTEGRATION_TESTS, MSW_ONLY_IN_INTEGRATION_TESTS_IN_DOUBLES]);
