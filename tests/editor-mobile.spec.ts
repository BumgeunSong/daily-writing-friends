import { test, expect, devices } from '@playwright/test';
import { getTextContent, toolbarButton, EDITOR_URL, EDITOR_AREA, EDITOR_OUTPUT } from './helpers/editor-helpers';

// Use mobile viewport for all tests in this suite
test.use({ ...devices['Pixel 5'] });

test.describe('모바일 화면의 에디터', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(EDITOR_URL);
    await page.waitForSelector(EDITOR_AREA, { timeout: 10000 });
  });

  test('모바일 화면에서 에디터가 그려진다', async ({ page }) => {
    const editor = page.locator(EDITOR_AREA);
    await expect(editor).toBeVisible();
  });

  test('모바일 화면에서 여러 줄을 입력할 수 있다', async ({ page }) => {
    await page.click(EDITOR_AREA);
    for (let i = 0; i < 10; i++) {
      await page.keyboard.type(`Line ${i + 1}`);
      await page.keyboard.press('Enter');
    }

    await expect(async () => {
      const text = await getTextContent(page.locator(EDITOR_OUTPUT));
      expect(text).toContain('Line 10');
    }).toPass({ timeout: 5000 });
  });

  test('모바일 화면에서 입력한 글이 출력에 그대로 나온다', async ({ page }) => {
    await page.click(EDITOR_AREA);
    await page.keyboard.type('Mobile typing test');

    await expect(async () => {
      const text = await getTextContent(page.locator(EDITOR_OUTPUT));
      expect(text).toContain('Mobile typing test');
    }).toPass({ timeout: 5000 });
  });

  test('모바일 화면에서 서식 버튼과 이미지 버튼이 보인다', async ({ page }) => {
    await expect(toolbarButton(page, 'Bold')).toBeVisible();
    await expect(toolbarButton(page, 'Insert Image')).toBeVisible();
  });

  test('긴 글을 쓰고 맨 위로 스크롤해도 서식 툴바는 화면에 남아 있다', async ({ page }) => {
    await page.click(EDITOR_AREA);

    // 화면을 넘길 만큼 길게 쓴다.
    for (let i = 0; i < 30; i++) {
      await page.keyboard.type(`Line ${i + 1} of long content`);
      await page.keyboard.press('Enter');
    }

    // 글 맨 위로 올리면 글 흐름 안에 있는 툴바는 화면 밖으로 밀려난다. 하단에 고정된 툴바만 남는다.
    await page.mouse.wheel(0, -10000);
    await expect(page.locator(EDITOR_AREA).getByText('Line 1 of long content')).toBeInViewport();

    await expect(toolbarButton(page, 'Bold')).toBeInViewport();
  });

  test('모바일 화면에서 한글을 입력할 수 있다', async ({ page }) => {
    await page.click(EDITOR_AREA);
    await page.keyboard.type('모바일에서 한글 입력 테스트');

    await expect(async () => {
      const text = await getTextContent(page.locator(EDITOR_OUTPUT));
      expect(text).toContain('모바일에서 한글 입력 테스트');
    }).toPass({ timeout: 5000 });
  });
});
