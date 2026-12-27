import tseslint from 'typescript-eslint';
import noPlainComment from './eslint-local-rules/no-plain-comment.js';

/**
 * 주석 법의 기계 판정 전용 설정이다. 저장소 루트를 cwd로 실행하며 앱 코드 4곳을 한 번에 본다.
 * 타입 정보가 필요 없어 빠르고 같은 입력에 같은 결과를 낸다.
 * 기존 위반은 scripts/comment-law/baseline.json에 건수로 두고, 늘면 실패시킨다.
 */
export default tseslint.config({
  files: [
    'apps/web/src/**/*.{ts,tsx}',
    'apps/admin/src/**/*.{ts,tsx}',
    'apps/mcp/{app,lib}/**/*.{ts,tsx}',
    'supabase/functions/**/*.ts',
  ],
  ignores: [
    '**/node_modules/**',
    '**/*.test.{ts,tsx}',
    '**/*.spec.{ts,tsx}',
    '**/__tests__/**',
    '**/__mocks__/**',
    '**/__fixtures__/**',
    '**/*.stories.{ts,tsx}',
    '**/*.d.ts',
    'apps/web/src/test/**',
    'apps/web/src/setupTest*.ts',
    'apps/web/src/shared/external/database.types.ts',
    'supabase/functions/tests/**',
    'supabase/functions/**/tests/**',
    'supabase/functions/**/*-test.ts',
  ],
  languageOptions: { parser: tseslint.parser },
  linterOptions: { reportUnusedDisableDirectives: 'off', noInlineConfig: true },
  plugins: { local: { rules: { 'no-plain-comment': noPlainComment } } },
  rules: { 'local/no-plain-comment': 'error' },
});
