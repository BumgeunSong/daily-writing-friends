import type { Rollup } from 'vite';
import { STORAGE_KEYS } from '../lib/storage/keys';

/**
 * 로그인 신호(localStorage currentUser)가 어느 쪽일 때만 preload할지.
 * 신호가 틀려도 최적화만 놓치고 동작은 그대로다.
 */
export type PreloadAudience = 'signed-in' | 'signed-out';

/** location.pathname 정규식과 그 경로가 첫 화면에 쓰는 라우트 모듈(경로 접미사). */
export interface RoutePreloadRule {
  /** router.tsx에 정의된 경로. 테스트가 라우트 정의와 이어 준다. */
  routePath: string;
  pattern: string;
  sources: string[];
  audience?: PreloadAudience;
}

export interface RoutePreloadEntry {
  pattern: string;
  files: string[];
  audience?: PreloadAudience;
}

export type BundleChunk = Rollup.OutputChunk;
type Bundle = Rollup.OutputBundle;

/**
 * 첫 페인트에 필요한 공개 경로와 board 경로.
 * `/`는 RootRedirect가 로그인 상태로 목적지를 정하므로 넣지 않는다.
 */
export const ROUTE_PRELOAD_RULES: RoutePreloadRule[] = [
  { routePath: 'join', pattern: '^/join/?$', sources: ['/login/components/JoinIntroPage.tsx'] },
  {
    routePath: 'login',
    pattern: '^/login/?$',
    sources: ['/login/components/LoginPage.tsx'],
    // 로그인 상태에서는 LoginPage가 바로 다른 경로로 보낸다.
    audience: 'signed-out',
  },
  { routePath: 'preview', pattern: '^/preview/?$', sources: ['/preview/components/PreviewBoardPage.tsx'] },
  {
    routePath: 'board/:boardId',
    pattern: '^/board/[^/]+/?$',
    sources: ['/board/components/BoardPage.tsx', '/board/hooks/useBoardLoader.ts'],
    // 비로그인은 PrivateRoutes가 /login으로 보낸다.
    audience: 'signed-in',
  },
];

function chunksOf(bundle: Bundle): BundleChunk[] {
  return Object.values(bundle).filter((item): item is BundleChunk => item.type === 'chunk');
}

function collectStaticImports(roots: string[], byFile: Map<string, BundleChunk>): Set<string> {
  const seen = new Set<string>();
  const pending = [...roots];
  while (pending.length > 0) {
    const file = pending.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    pending.push(...(byFile.get(file)?.imports ?? []));
  }
  return seen;
}

/**
 * 규칙마다 미리 받을 chunk 파일 목록을 계산한다.
 * 진입 chunk가 이미 정적으로 받는 파일은 index.html이 따로 preload하므로 뺀다.
 */
export function buildRoutePreloadMap(
  bundle: Bundle,
  rules: RoutePreloadRule[],
  warn: (message: string) => void,
): RoutePreloadEntry[] {
  const chunks = chunksOf(bundle);
  const byFile = new Map(chunks.map((c) => [c.fileName, c]));
  const entryFiles = collectStaticImports(
    chunks.filter((c) => c.isEntry).map((c) => c.fileName),
    byFile,
  );

  const entries: RoutePreloadEntry[] = [];
  for (const { pattern, sources, audience } of rules) {
    const roots: string[] = [];
    for (const source of sources) {
      const found = chunks.find((c) => c.moduleIds.some((id) => id.endsWith(source)));
      if (found) roots.push(found.fileName);
      else warn(`route preload: 번들에서 ${source} chunk를 찾지 못해 ${pattern} 규칙을 건너뛴다`);
    }
    if (roots.length !== sources.length) continue;
    const files = [...collectStaticImports(roots, byFile)].filter((f) => !entryFiles.has(f));
    entries.push({ pattern, files, audience });
  }
  return entries;
}

type PreloadRules = [pattern: string, hrefs: string[], audience: PreloadAudience | null][];

/**
 * 경로가 일치하는 첫 규칙의 chunk를 modulepreload link로 head에 넣는다.
 * audience가 있는 규칙은 localStorage의 currentUser 유무가 맞을 때만 넣는다. 값은 파싱하지 않는다.
 * 인라인 스크립트로 직렬화되므로 바깥 스코프를 참조하면 안 된다.
 */
export function insertRoutePreloads(rules: PreloadRules, pathname: string, userKey: string): void {
  let signedIn: boolean;
  try {
    signedIn = localStorage.getItem(userKey) !== null;
  } catch {
    signedIn = false;
  }
  for (const [pattern, hrefs, audience] of rules) {
    if (!new RegExp(pattern).test(pathname)) continue;
    if (audience === 'signed-in' && !signedIn) return;
    if (audience === 'signed-out' && signedIn) return;
    for (const href of hrefs) {
      const link = document.createElement('link');
      link.rel = 'modulepreload';
      link.href = href;
      document.head.appendChild(link);
    }
    return;
  }
}

/** insertRoutePreloads를 즉시 실행하는 인라인 스크립트 본문. */
export function renderPreloadScript(entries: RoutePreloadEntry[], base: string): string {
  const prefix = base.endsWith('/') ? base : `${base}/`;
  const rules: PreloadRules = entries.map((e) => [
    e.pattern,
    e.files.map((f) => prefix + f),
    e.audience ?? null,
  ]);
  const json = JSON.stringify(rules).replace(/</g, '\\u003c');
  const userKey = JSON.stringify(STORAGE_KEYS.CURRENT_USER);
  return `(${insertRoutePreloads.toString()})(${json},location.pathname,${userKey})`;
}
