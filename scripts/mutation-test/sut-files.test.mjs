import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { sutFilesOf } from './sut-files.mjs';

const ts = createRequire(import.meta.url)('typescript');
const SRC = '/repo/apps/web/src';
const FILE = `${SRC}/post/utils/a.test.ts`;
const EXISTING = new Set([`${SRC}/post/utils/a.ts`, `${SRC}/shared/b/index.tsx`, `${SRC}/test/utils/render.tsx`, `${SRC}/post/utils/other.test.ts`, `${SRC}/shared/types.d.ts`]);
const sutOf = (source) => sutFilesOf({ ts, source, file: FILE, srcRoot: SRC, exists: (path) => EXISTING.has(path) });

test('상대 경로와 별칭 import를 대상 파일로 푼다', () => {
  assert.deepEqual(sutOf("import { a } from './a';\nimport { b } from '@/shared/b';"), [`${SRC}/post/utils/a.ts`, `${SRC}/shared/b/index.tsx`]);
});

test('테스트 도구, 테스트 파일, 선언 파일은 대상이 아니다', () => {
  assert.deepEqual(sutOf("import { r } from '@/test/utils/render';\nimport { o } from './other.test';\nimport { t } from '@/shared/types';"), []);
});

test('패키지 import와 type import는 대상이 아니다', () => {
  assert.deepEqual(sutOf("import { it } from 'vitest';\nimport type { A } from './a';"), []);
});

test('없는 파일은 건너뛴다', () => {
  assert.deepEqual(sutOf("import { m } from './missing';"), []);
});

test('같은 파일을 두 번 import해도 한 번만 돌려준다', () => {
  assert.deepEqual(sutOf("import { a } from './a';\nimport { a2 } from '@/post/utils/a';"), [`${SRC}/post/utils/a.ts`]);
});
