// 사용: node scripts/hosting-migration/smoke.mjs <URL> [스크린샷 디렉터리]
// 라우팅(딥링크 새로고침), 로그인 화면, 이미지 로딩, 콘솔 에러, Supabase 요청을 확인한다.
import { chromium } from '@playwright/test';

const [origin, outDir = '/tmp/hosting-smoke'] = process.argv.slice(2);
if (!origin) {
  console.error('usage: smoke.mjs <url> [out-dir]');
  process.exit(2);
}
const results = [];
const record = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
};

const browser = await chromium.launch();
for (const [label, viewport] of [['mobile-390', { width: 390, height: 844 }], ['desktop-1280', { width: 1280, height: 800 }]]) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const consoleErrors = [];
  const failedRequests = [];
  const supabaseCalls = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('requestfailed', (r) => r.url().startsWith(origin) && failedRequests.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => {
    if (r.url().includes('.supabase.co')) supabaseCalls.push(r.status());
    if (r.url().startsWith(origin) && r.status() >= 400) failedRequests.push(`${r.url()} ${r.status()}`);
  });

  await page.goto(`${origin}/login`, { waitUntil: 'networkidle' });
  await page.locator('#root > *').first().waitFor({ timeout: 15000 }).catch(() => {});
  const loginVisible = (await page.locator('#root').innerHTML().catch(() => '')).length > 0;
  record(`${label} /login 렌더`, loginVisible);
  await page.screenshot({ path: `${outDir}/${label}-login.png` });

  await page.goto(`${origin}/board/deep-link-probe`, { waitUntil: 'networkidle' });
  record(`${label} 딥링크 새로고침 후 앱 부팅`, (await page.locator('#root').innerHTML()).length > 0, `url=${new URL(page.url()).pathname}`);

  await page.goto(`${origin}/`, { waitUntil: 'networkidle' });
  const brokenImages = await page.$$eval('img', (imgs) => imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.src));
  record(`${label} 깨진 이미지 없음`, brokenImages.length === 0, brokenImages.join(','));
  record(`${label} Supabase 요청 응답`, supabaseCalls.length > 0 && supabaseCalls.every((s) => s < 500), `statuses=${[...new Set(supabaseCalls)]}`);
  record(`${label} 자기 도메인 4xx/5xx 없음`, failedRequests.length === 0, failedRequests.slice(0, 3).join(' | '));
  record(`${label} 콘솔 에러 없음`, consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | '));
  await page.screenshot({ path: `${outDir}/${label}-root.png` });
  await context.close();
}
await browser.close();
process.exit(results.every((r) => r.ok) ? 0 : 1);
