import { test, expect } from '@playwright/test';

const BOARD_ID = 'e2e-test-board';
// 시드 글은 모두 같은 작성자의 공개 글이고 5번째가 가운데라 최신 3개에 들지도, 가장 오래되지도 않는다.
const CURRENT_POST_ID = 'e2e-post-005';
const CURRENT_POST_TITLE = 'E2E Seeded Post 6';
const MORE_FROM_AUTHOR_LIMIT = 3;

test.describe('More From Author', () => {
  // 다른 쓰기 테스트가 같은 작성자의 새 글을 만들 수 있어 카드 제목은 단언하지 않고 구조만 확인한다.
  test('글 상세의 본문과 댓글 사이에 작성자의 다른 글이 3개 보이고 현재 글은 빠진다', async ({ page }) => {
    await page.goto(`/board/${BOARD_ID}/post/${CURRENT_POST_ID}`);
    await expect(page.getByRole('heading', { name: CURRENT_POST_TITLE })).toBeVisible({ timeout: 30000 });

    const moreSection = page.getByRole('region', { name: '더보기' });
    const cards = moreSection.getByRole('link');
    await expect(cards).toHaveCount(MORE_FROM_AUTHOR_LIMIT, { timeout: 15000 });

    const hrefs = await cards.evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    expect(hrefs.every((href) => href?.startsWith('/board/'))).toBe(true);
    expect(hrefs.some((href) => href?.endsWith(`/post/${CURRENT_POST_ID}`))).toBe(false);

    const postTitleBox = await page.getByRole('heading', { name: CURRENT_POST_TITLE }).boundingBox();
    const moreBox = await moreSection.boundingBox();
    const commentInputBox = await page.getByRole('textbox', { name: /댓글|글값/ }).boundingBox();
    expect(postTitleBox && moreBox && commentInputBox).toBeTruthy();
    expect(moreBox!.y).toBeGreaterThan(postTitleBox!.y);
    expect(commentInputBox!.y).toBeGreaterThan(moreBox!.y + moreBox!.height - 1);
  });

  test('카드를 누르면 그 글의 상세로 이동하고 화면 맨 위에서 시작한다', async ({ page }) => {
    await page.goto(`/board/${BOARD_ID}/post/${CURRENT_POST_ID}`);
    const firstCard = page.getByRole('region', { name: '더보기' }).getByRole('link').first();
    await expect(firstCard).toBeVisible({ timeout: 30000 });
    const targetHref = await firstCard.getAttribute('href');
    await firstCard.scrollIntoViewIfNeeded();

    await firstCard.click();

    await expect(page).toHaveURL(new RegExp(`${targetHref}$`));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  });
});
