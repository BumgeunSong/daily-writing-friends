// 테스트 영역의 유일한 정의. 프로덕션 린트는 이 목록을 제외하고, 테스트 린트는 이 목록만 본다.
export const TEST_FILE_GLOBS = ['src/**/*.{test,spec}.{ts,tsx}', 'src/test/**/*.{ts,tsx}', 'src/setupTest*.ts'];

/** raw `vi`를 써도 되는 공인 double의 자리. 테스트 영역 안에서 이 경로만 예외다. */
export const AUTHORIZED_DOUBLE_GLOBS = ['src/test/**/*.{ts,tsx}', 'src/setupTest*.ts'];
