import { ESLint } from 'eslint';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// 타입 정보 린트는 프로젝트에 있는 파일만 받는다. 내용은 lintText가 덮어쓴다.
const EXISTING_TEST_FILE = 'src/shared/utils/dateUtils.test.ts';
export const webDir = resolve(here, '../../apps/web');

/** 테스트 config로 코드 조각을 린트하고 걸린 규칙 id를 돌려준다. */
export async function ruleIdsFor(code, filePath = EXISTING_TEST_FILE) {
  const eslint = new ESLint({ cwd: webDir, overrideConfigFile: resolve(webDir, 'eslint.test.config.js') });
  const [result] = await eslint.lintText(code, { filePath: resolve(webDir, filePath) });
  return result.messages.map((message) => message.ruleId ?? message.message);
}
