import { test, expect } from '@playwright/test';
import { modPress, modShiftPress, toolbarButton, EDITOR_URL, EDITOR_AREA, EDITOR_OUTPUT } from './helpers/editor-helpers';

test.describe('에디터 서식', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(EDITOR_URL);
    await page.waitForSelector(EDITOR_AREA, { timeout: 10000 });
  });

  test('밑줄 버튼을 누르고 쓴 글자는 <u>로 감싸진다', async ({ page }) => {
    await page.click(EDITOR_AREA);
    await toolbarButton(page, 'Underline').click();
    await page.click(EDITOR_AREA);
    await page.keyboard.type('underlined text');
    await expect(async () => {
      const html = await page.locator(EDITOR_OUTPUT).innerHTML();
      expect(html).toContain('<u>');
    }).toPass({ timeout: 5000 });
  });

  test('제목 서식을 Undo하면 제목이 풀린다', async ({ page }) => {
    // Apply heading via toolbar, then undo it
    await page.click(EDITOR_AREA);
    await page.keyboard.type('hello');
    await expect(async () => {
      const html = await page.locator(EDITOR_OUTPUT).innerHTML();
      expect(html).toContain('hello');
    }).toPass({ timeout: 5000 });

    await toolbarButton(page, 'Heading 1').click();
    await page.keyboard.type(' ');
    await expect(async () => {
      const html = await page.locator(EDITOR_OUTPUT).innerHTML();
      expect(html).toContain('<h1>');
    }).toPass({ timeout: 5000 });

    // Undo heading
    await modPress(page, 'Z');
    await modPress(page, 'Z');
    await expect(async () => {
      const html = await page.locator(EDITOR_OUTPUT).innerHTML();
      expect(html).not.toContain('<h1>');
    }).toPass({ timeout: 5000 });
  });

  test('Undo한 제목 서식을 Redo하면 제목이 돌아온다', async ({ page }) => {
    await page.click(EDITOR_AREA);
    await page.keyboard.type('hello');
    await expect(async () => {
      const html = await page.locator(EDITOR_OUTPUT).innerHTML();
      expect(html).toContain('hello');
    }).toPass({ timeout: 5000 });

    // Apply heading
    await toolbarButton(page, 'Heading 1').click();
    await page.keyboard.type(' ');
    await expect(async () => {
      const html = await page.locator(EDITOR_OUTPUT).innerHTML();
      expect(html).toContain('<h1>');
    }).toPass({ timeout: 5000 });

    // Undo heading
    await modPress(page, 'Z');
    await modPress(page, 'Z');
    await expect(async () => {
      const html = await page.locator(EDITOR_OUTPUT).innerHTML();
      expect(html).not.toContain('<h1>');
    }).toPass({ timeout: 5000 });

    // Redo heading
    await modShiftPress(page, 'Z');
    await modShiftPress(page, 'Z');
    await expect(async () => {
      const html = await page.locator(EDITOR_OUTPUT).innerHTML();
      expect(html).toContain('<h1>hello');
    }).toPass({ timeout: 5000 });
  });
});
