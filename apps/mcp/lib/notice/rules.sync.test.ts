import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const stripComments = (code: string) =>
  code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n')
    .trim();

it('웹의 noticeRules.ts와 복사본의 코드가 갈라지지 않는다(주석 제외)', () => {
  const web = readFileSync(path.resolve(__dirname, '../../../web/src/post/utils/noticeRules.ts'), 'utf8');
  const copy = readFileSync(path.resolve(__dirname, 'rules.ts'), 'utf8');
  expect(stripComments(copy)).toBe(stripComments(web));
});
