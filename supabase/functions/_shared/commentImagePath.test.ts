import { assertEquals } from 'jsr:@std/assert@1';
import { isValidCommentImagePath } from './commentImagePath.ts';

Deno.test('isValidCommentImagePath', async (t) => {
  await t.step('uid/날짜/파일 경로는 유효', () => {
    assertEquals(isValidCommentImagePath('u1/20261208/101010_abc.png'), true);
  });
  await t.step('문자열이 아니거나 비면 무효', () => {
    assertEquals(isValidCommentImagePath(undefined), false);
    assertEquals(isValidCommentImagePath(''), false);
  });
  await t.step('폴더 없는 단일 세그먼트는 무효', () => {
    assertEquals(isValidCommentImagePath('abc.png'), false);
  });
  await t.step('.. 이나 빈 세그먼트는 무효', () => {
    assertEquals(isValidCommentImagePath('u1/../u2/a.png'), false);
    assertEquals(isValidCommentImagePath('u1//a.png'), false);
  });
});
