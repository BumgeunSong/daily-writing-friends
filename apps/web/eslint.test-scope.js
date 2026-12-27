// 테스트 영역의 유일한 정의. 프로덕션 린트는 이 목록을 제외하고, 테스트 린트는 이 목록만 본다.
export const TEST_FILE_GLOBS = ['src/**/*.{test,spec}.{ts,tsx}', 'src/test/**/*.{ts,tsx}', 'src/setupTest*.ts'];
