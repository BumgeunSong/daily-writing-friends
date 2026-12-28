// 테스트가 import하는 대상 코드(SUT) 파일을 찾는다. 공유 테스트 도구와 테스트 파일은 SUT가 아니다.
import { dirname, join, resolve } from 'node:path';

const EXTENSIONS = ['.ts', '.tsx', '/index.ts', '/index.tsx'];
const NOT_SUT = /(?:^|\/)src\/test\/|\.test\.[jt]sx?$|\.d\.ts$|(?:^|\/)setupTest/;
const ALIAS = '@/';

/**
 * @param {{ ts: typeof import('typescript'), source: string, file: string, srcRoot: string, exists: (path: string) => boolean }} input
 * @returns {string[]} 절대 경로
 */
export function sutFilesOf({ ts, source, file, srcRoot, exists }) {
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const specifiers = sourceFile.statements
    .filter((statement) => ts.isImportDeclaration(statement) && !statement.importClause?.isTypeOnly)
    .map((statement) => statement.moduleSpecifier.text);
  const resolved = specifiers.flatMap((specifier) => {
    const base = specifier.startsWith(ALIAS) ? join(srcRoot, specifier.slice(ALIAS.length)) : specifier.startsWith('.') ? resolve(dirname(file), specifier) : null;
    return base === null ? [] : [firstExisting(base, exists)];
  });
  return [...new Set(resolved.filter((path) => path !== null && !NOT_SUT.test(path)))];
}

const firstExisting = (base, exists) => [base, ...EXTENSIONS.map((extension) => base + extension)].find((candidate) => /\.[jt]sx?$/.test(candidate) && exists(candidate)) ?? null;
