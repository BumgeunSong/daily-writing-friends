import tseslint from 'typescript-eslint';
import noSwallowedError from './eslint-local-rules/no-swallowed-error.js';
import consumeSupabaseError from './eslint-local-rules/consume-supabase-error.js';
import noCaptureInOnError from './eslint-local-rules/no-capture-in-on-error.js';
import noGenericErrorThrow from './eslint-local-rules/no-generic-error-throw.js';
import closedValueBypass from './eslint-local-rules/closed-value-bypass.js';
import unregisteredClosedValue from './eslint-local-rules/unregistered-closed-value.js';

// 에러 핸들링 컨벤션(docs/ERROR_HANDLING.md)의 기계 판정 규칙 전용 설정.
// 타입 정보가 필요 없어 빠르고, 같은 입력에 같은 결과를 낸다.
// 기존 위반은 scripts/error-handling/baseline.json에 건수로 기록하고 늘면 실패시킨다.
export default tseslint.config({
  files: ['src/**/*.{ts,tsx}'],
  ignores: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/shared/external/database.types.ts'],
  languageOptions: { parser: tseslint.parser },
  plugins: {
    local: {
      rules: {
        'no-swallowed-error': noSwallowedError,
        'consume-supabase-error': consumeSupabaseError,
        'no-capture-in-on-error': noCaptureInOnError,
        'no-generic-error-throw': noGenericErrorThrow,
        'closed-value-bypass': closedValueBypass,
        'unregistered-closed-value': unregisteredClosedValue,
      },
    },
  },
  rules: {
    'local/no-swallowed-error': 'error',
    'local/consume-supabase-error': 'error',
    'local/no-capture-in-on-error': 'error',
    'local/no-generic-error-throw': 'error',
    'local/closed-value-bypass': 'error',
    // 이름 휴리스틱이라 경고만 한다. 기준선에 넣지 않는다.
    'local/unregistered-closed-value': 'warn',
  },
});
