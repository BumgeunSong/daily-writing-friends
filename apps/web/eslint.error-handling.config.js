import tseslint from 'typescript-eslint';
import noSwallowedError from './eslint-local-rules/no-swallowed-error.js';
import consumeSupabaseError from './eslint-local-rules/consume-supabase-error.js';
import noCaptureInOnError from './eslint-local-rules/no-capture-in-on-error.js';
import noGenericErrorThrow from './eslint-local-rules/no-generic-error-throw.js';
import noEnumLiteralClosedValue from './eslint-local-rules/no-enum-literal-closed-value.js';
import closedValueBypass from './eslint-local-rules/closed-value-bypass.js';
import { TEST_FILE_GLOBS } from './eslint.test-scope.js';
import noLiteralNoActionMessage from './eslint-local-rules/no-literal-no-action-message.js';

// 결정 값 타입 이름. 새 결정 값은 여기에 추가한다.
const CLOSED_VALUE_TYPES = ['PostVisibility', 'BoardPermission', 'BoardAccessDenial'];

// 에러 핸들링 컨벤션(docs/ERROR_HANDLING.md)의 기계 판정 규칙 전용 설정.
// 타입 정보가 필요 없어 빠르고, 같은 입력에 같은 결과를 낸다.
// 기존 위반은 scripts/error-handling/baseline.json에 건수로 기록하고 늘면 실패시킨다.
export default tseslint.config({
  files: ['src/**/*.{ts,tsx}'],
  ignores: [...TEST_FILE_GLOBS, 'src/shared/external/database.types.ts'],
  languageOptions: { parser: tseslint.parser },
  plugins: {
    local: {
      rules: {
        'no-swallowed-error': noSwallowedError,
        'consume-supabase-error': consumeSupabaseError,
        'no-capture-in-on-error': noCaptureInOnError,
        'no-generic-error-throw': noGenericErrorThrow,
        'closed-value-bypass': closedValueBypass,
        'no-literal-no-action-message': noLiteralNoActionMessage,
        'no-enum-literal-closed-value': noEnumLiteralClosedValue,
      },
    },
  },
  rules: {
    'local/no-swallowed-error': 'error',
    'local/consume-supabase-error': 'error',
    'local/no-capture-in-on-error': 'error',
    'local/no-generic-error-throw': 'error',
    'local/closed-value-bypass': ['error', { registeredTypes: CLOSED_VALUE_TYPES }],
    'local/no-literal-no-action-message': 'error',
    // 이름 휴리스틱이라 경고만 한다. 기준선에 넣지 않는다.
    'local/no-enum-literal-closed-value': 'warn',
  },
});
