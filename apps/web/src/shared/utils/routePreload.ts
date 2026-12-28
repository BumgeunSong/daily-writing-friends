/** location.pathname 정규식과 그 경로가 첫 화면에 쓰는 라우트 모듈(경로 접미사). */
export interface RoutePreloadRule {
  pattern: string;
  sources: string[];
}

export interface RoutePreloadEntry {
  pattern: string;
  files: string[];
}

/** Rollup 번들 chunk 중 이 모듈이 쓰는 필드만 뽑은 타입. */
export interface BundleChunk {
  type: 'chunk';
  fileName: string;
  moduleIds: string[];
  imports: string[];
  isEntry: boolean;
}

type Bundle = Record<string, { type: string } | BundleChunk>;

/**
 * 첫 페인트에 필요한 공개 경로와 board 경로.
 * `/`는 RootRedirect가 로그인 상태로 목적지를 정하므로 넣지 않는다.
 */
export const ROUTE_PRELOAD_RULES: RoutePreloadRule[] = [
  { pattern: '^/join/?$', sources: ['/login/components/JoinIntroPage.tsx'] },
  { pattern: '^/login/?$', sources: ['/login/components/LoginPage.tsx'] },
  { pattern: '^/preview/?$', sources: ['/preview/components/PreviewBoardPage.tsx'] },
  {
    pattern: '^/board/[^/]+/?$',
    sources: ['/board/components/BoardPage.tsx', '/board/hooks/useBoardLoader.ts'],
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
export function buildRoutePreloadMap(bundle: Bundle, rules: RoutePreloadRule[]): RoutePreloadEntry[] {
  const chunks = chunksOf(bundle);
  const byFile = new Map(chunks.map((c) => [c.fileName, c]));
  const entryFiles = collectStaticImports(
    chunks.filter((c) => c.isEntry).map((c) => c.fileName),
    byFile,
  );

  return rules.map(({ pattern, sources }) => {
    const roots = sources.map((source) => {
      const found = chunks.find((c) => c.moduleIds.some((id) => id.endsWith(source)));
      if (!found) throw new Error(`route preload: 번들에서 ${source} chunk를 찾지 못했다`);
      return found.fileName;
    });
    const files = [...collectStaticImports(roots, byFile)].filter((f) => !entryFiles.has(f));
    return { pattern, files };
  });
}

type PreloadRules = [pattern: string, hrefs: string[]][];

/**
 * 경로가 일치하는 첫 규칙의 chunk를 modulepreload link로 head에 넣는다.
 * 인라인 스크립트로 직렬화되므로 바깥 스코프를 참조하면 안 된다.
 */
export function insertRoutePreloads(rules: PreloadRules, pathname: string): void {
  for (const [pattern, hrefs] of rules) {
    if (!new RegExp(pattern).test(pathname)) continue;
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
  const rules: PreloadRules = entries.map((e) => [e.pattern, e.files.map((f) => prefix + f)]);
  const json = JSON.stringify(rules).replace(/</g, '\\u003c');
  return `(${insertRoutePreloads.toString()})(${json},location.pathname)`;
}
