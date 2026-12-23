import { test, expect } from '@playwright/test';

const BOARD_ID = 'e2e-test-board';
const POST_CARD = '[role="button"][aria-label="게시글 상세로 이동"]';

test.describe('글 목록 무한 스크롤', () => {
  test('게시판에 들어가면 글 카드가 보인다', async ({ page }) => {
    await page.goto(`/board/${BOARD_ID}`);
    await page.waitForLoadState('networkidle');

    // Wait for post cards to render
    const postCards = page.locator(POST_CARD);
    await expect(postCards.first()).toBeVisible({ timeout: 30000 });

    const initialCount = await postCards.count();
    expect(initialCount).toBeGreaterThan(0);
  });

  test('아래로 스크롤하면 글 카드가 더 불러와진다', async ({ page }) => {
    await page.goto(`/board/${BOARD_ID}`);
    await page.waitForLoadState('networkidle');

    // Wait for initial posts to render
    const postCards = page.locator(POST_CARD);
    await expect(postCards.first()).toBeVisible({ timeout: 30000 });
    const initialCount = await postCards.count();

    // Scroll to the last visible post
    await postCards.last().scrollIntoViewIfNeeded();

    // Wait for the next page of data to load
    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().includes('/rest/v1/posts') &&
        response.status() === 200,
      { timeout: 15000 },
    );

    // Trigger scroll to fire intersection observer
    await page.mouse.wheel(0, 500);

    await responsePromise;

    // New posts render after the response; wait for the cards instead of a fixed delay
    await expect.poll(() => postCards.count()).toBeGreaterThan(initialCount);
  });
});
