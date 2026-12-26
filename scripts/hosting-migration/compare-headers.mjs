// 사용: node scripts/hosting-migration/compare-headers.mjs <기준 URL> <대상 URL>
// 보호된 프리뷰는 VERCEL_BYPASS_SECRET 환경변수로 우회한다. 값은 출력하지 않는다.
const [baseUrl, targetUrl] = process.argv.slice(2);
if (!baseUrl || !targetUrl) {
  console.error('usage: compare-headers.mjs <base-url> <target-url>');
  process.exit(2);
}

const COMPARED_HEADERS = ['cache-control', 'content-type'];
const bypass = process.env.VERCEL_BYPASS_SECRET;

async function fetchText(origin, path) {
  const res = await fetch(origin + path, {
    redirect: 'manual',
    headers: bypass && origin === targetUrl ? { 'x-vercel-protection-bypass': bypass } : {},
  });
  return { res, body: await res.text() };
}

async function pickAssetPaths(origin) {
  const { body } = await fetchText(origin, '/');
  const entry = body.match(/\/assets\/index-[^"]+\.js/)?.[0];
  const css = body.match(/\/assets\/[^"]+\.css/)?.[0];
  return [entry, css].filter(Boolean);
}

const staticPaths = [
  '/',
  '/board/probe',
  '/login',
  '/manifest.json',
  '/writing_girl.webp',
  '/pencil_icon.svg',
  '/pencil_icon.png',
  '/mockServiceWorker.js',
  '/__e2e-login.html',
  '/no-such-image.png',
];
const baseAssets = await pickAssetPaths(baseUrl);
const targetAssets = await pickAssetPaths(targetUrl);
const paths = [...staticPaths, '/assets/missing-chunk.js', ...targetAssets];

let mismatches = 0;
const rows = [];
for (const path of paths) {
  // 해시가 다른 배포끼리 비교하므로 실제 자산은 각 배포의 자기 파일과 짝짓는다.
  const baseIndex = targetAssets.indexOf(path);
  const basePath = baseIndex >= 0 ? (baseAssets[baseIndex] ?? path) : path;
  const [base, target] = await Promise.all([fetchText(baseUrl, basePath), fetchText(targetUrl, path)]);
  const diffs = [];
  if (base.res.status !== target.res.status) {
    diffs.push(`status ${base.res.status}→${target.res.status}`);
  }
  for (const name of COMPARED_HEADERS) {
    const a = base.res.headers.get(name);
    const b = target.res.headers.get(name);
    if (a !== b) diffs.push(`${name}: ${a} → ${b}`);
  }
  if (diffs.length) mismatches += 1;
  rows.push(
    `${diffs.length ? 'DIFF' : 'SAME'} ${path}  [${target.res.status} ${target.res.headers.get('cache-control')}]` +
      (diffs.length ? `\n     ${diffs.join('\n     ')}` : ''),
  );
}

console.log(`base=${baseUrl}\ntarget=${targetUrl}\n`);
console.log(rows.join('\n'));
console.log(`\n${paths.length} paths, ${mismatches} differ`);
