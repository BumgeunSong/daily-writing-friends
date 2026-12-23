import { test, expect } from '@playwright/test';
import { modPress, modShiftPress, getTextContent, EDITOR_URL, EDITOR_AREA, EDITOR_OUTPUT } from './helpers/editor-helpers';

test.describe('에디터 Undo/Redo', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install();
    await page.goto(EDITOR_URL);
    await page.waitForSelector(EDITOR_AREA, { timeout: 10000 });
  });

  test('입력한 글이 출력에 나온다', async ({ page }) => {
    await page.click(EDITOR_AREA);
    await page.keyboard.type('Hello from paste test');
    await expect(async () => {
      const text = await getTextContent(page.locator(EDITOR_OUTPUT));
      expect(text).toContain('Hello from paste test');
    }).toPass({ timeout: 5000 });
  });

  test('Undo는 마지막 입력 묶음만 지운다', async ({ page }) => {
    await page.click(EDITOR_AREA);
    await page.keyboard.type('first');

    // The editor history groups edits typed within 500ms into one undo step, so move the clock
    // past that window to make the next input its own batch.
    await page.clock.fastForward(1000);
    await page.keyboard.type(' second');

    await expect(async () => {
      const html = await page.locator(EDITOR_OUTPUT).innerHTML();
      expect(html).toContain('second');
    }).toPass({ timeout: 5000 });

    // Undo last batch: only the second input goes, the first stays
    await modPress(page, 'Z');
    await expect(async () => {
      const html = await page.locator(EDITOR_OUTPUT).innerHTML();
      expect(html).not.toContain('second');
      expect(html).toContain('first');
    }).toPass({ timeout: 5000 });
  });

  test('Redo는 지운 입력 묶음을 되살린다', async ({ page }) => {
    await page.click(EDITOR_AREA);
    await page.keyboard.type('first');

    // The editor history groups edits typed within 500ms into one undo step, so move the clock
    // past that window to make the next input its own batch.
    await page.clock.fastForward(1000);
    await page.keyboard.type(' second');

    await expect(async () => {
      const html = await page.locator(EDITOR_OUTPUT).innerHTML();
      expect(html).toContain('second');
    }).toPass({ timeout: 5000 });

    await modPress(page, 'Z');
    await expect(async () => {
      const html = await page.locator(EDITOR_OUTPUT).innerHTML();
      expect(html).not.toContain('second');
      expect(html).toContain('first');
    }).toPass({ timeout: 5000 });

    await modShiftPress(page, 'Z');
    await expect(async () => {
      const html = await page.locator(EDITOR_OUTPUT).innerHTML();
      expect(html).toContain('first second');
    }).toPass({ timeout: 5000 });
  });
});
