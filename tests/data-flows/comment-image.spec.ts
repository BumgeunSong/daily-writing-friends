import { randomUUID } from 'node:crypto';

import { test, expect } from '@playwright/test';
import { cleanupWriteComments } from '../helpers/seed-cleanup';

const BOARD_ID = 'e2e-test-board';
const POST_ID = 'e2e-post-000';

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
  'base64',
);

test.describe('Comment image attachment', () => {
  let commentText: string;

  test.beforeEach(() => {
    commentText = `e2e-comment-image-${randomUUID()}`;
  });

  test.afterEach(async () => {
    await cleanupWriteComments(commentText);
  });

  test('attach an image to a comment, see its thumbnail, and open the viewer', async ({ page }) => {
    await page.goto(`/board/${BOARD_ID}/post/${POST_ID}`);
    await expect(page.getByRole('heading', { name: 'E2E Seeded Post 1' })).toBeVisible({ timeout: 30000 });

    await page.getByRole('textbox', { name: /댓글|글값/ }).fill(commentText);
    await page.getByLabel('이미지 파일 선택').first().setInputFiles({
      name: 'pixel.png',
      mimeType: 'image/png',
      buffer: ONE_PIXEL_PNG,
    });

    const attachment = page.getByTestId('comment-image-attachment');
    await expect(attachment).toHaveAttribute('data-status', 'uploaded', { timeout: 15000 });

    await page.getByRole('button', { name: '댓글 등록' }).click();
    await expect(attachment).toHaveCount(0);

    const comment = page.locator('[id^="comment-"]').filter({ hasText: commentText });
    await expect(comment.getByAltText('댓글 이미지')).toBeVisible({ timeout: 10000 });

    await comment.getByRole('button', { name: '이미지 크게 보기' }).click();
    await expect(page.getByRole('button', { name: '닫기' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: '닫기' })).toHaveCount(0);
  });

  test('an unsupported file only raises a toast and attaches nothing', async ({ page }) => {
    await page.goto(`/board/${BOARD_ID}/post/${POST_ID}`);
    await expect(page.getByRole('heading', { name: 'E2E Seeded Post 1' })).toBeVisible({ timeout: 30000 });

    await page.getByLabel('이미지 파일 선택').first().setInputFiles({
      name: 'photo.heic',
      mimeType: 'image/heic',
      buffer: Buffer.from('x'),
    });

    await expect(
      page.getByText('JPEG, PNG, WebP, GIF만 올릴 수 있어요. 선택한 파일은 heic 형식이에요.'),
    ).toBeVisible();
    await expect(page.getByTestId('comment-image-attachment')).toHaveCount(0);
  });
});
