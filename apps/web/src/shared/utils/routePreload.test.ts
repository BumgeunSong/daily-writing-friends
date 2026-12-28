import { describe, expect, it } from 'vitest';
import {
  buildRoutePreloadMap,
  renderPreloadScript,
  type BundleChunk,
  type RoutePreloadRule,
} from './routePreload';

function chunk(
  fileName: string,
  overrides: Partial<BundleChunk> = {},
): BundleChunk {
  return { type: 'chunk', fileName, moduleIds: [], imports: [], isEntry: false, ...overrides };
}

function bundleOf(...chunks: BundleChunk[]): Record<string, BundleChunk> {
  return Object.fromEntries(chunks.map((c) => [c.fileName, c]));
}

const joinRule: RoutePreloadRule = {
  pattern: '^/join/?$',
  sources: ['/login/components/JoinIntroPage.tsx'],
};

describe('buildRoutePreloadMap', () => {
  it('라우트 소스 chunk와 정적 의존 chunk를 모은다', () => {
    const bundle = bundleOf(
      chunk('assets/index.js', { isEntry: true }),
      chunk('assets/join.js', {
        moduleIds: ['/src/login/components/JoinIntroPage.tsx'],
        imports: ['assets/dep-a.js'],
      }),
      chunk('assets/dep-a.js', { imports: ['assets/dep-b.js'] }),
      chunk('assets/dep-b.js'),
    );

    const [entry] = buildRoutePreloadMap(bundle, [joinRule]);

    expect(entry.pattern).toBe(joinRule.pattern);
    expect(entry.files.sort((a, b) => a.localeCompare(b))).toEqual(['assets/dep-a.js', 'assets/dep-b.js', 'assets/join.js']);
  });

  it('진입 chunk가 이미 정적으로 받는 chunk는 제외한다', () => {
    const bundle = bundleOf(
      chunk('assets/index.js', { isEntry: true, imports: ['assets/react-vendor.js'] }),
      chunk('assets/join.js', {
        moduleIds: ['/src/login/components/JoinIntroPage.tsx'],
        imports: ['assets/react-vendor.js', 'assets/dep-a.js'],
      }),
      chunk('assets/react-vendor.js'),
      chunk('assets/dep-a.js'),
    );

    const [entry] = buildRoutePreloadMap(bundle, [joinRule]);

    expect(entry.files.sort((a, b) => a.localeCompare(b))).toEqual(['assets/dep-a.js', 'assets/join.js']);
  });

  it('순환 import에서도 끝난다', () => {
    const bundle = bundleOf(
      chunk('assets/join.js', {
        moduleIds: ['/src/login/components/JoinIntroPage.tsx'],
        imports: ['assets/a.js'],
      }),
      chunk('assets/a.js', { imports: ['assets/join.js'] }),
    );

    const [entry] = buildRoutePreloadMap(bundle, [joinRule]);

    expect(entry.files.sort((a, b) => a.localeCompare(b))).toEqual(['assets/a.js', 'assets/join.js']);
  });

  it('소스 chunk를 찾지 못하면 빌드를 실패시킨다', () => {
    const bundle = bundleOf(chunk('assets/index.js', { isEntry: true }));

    expect(() => buildRoutePreloadMap(bundle, [joinRule])).toThrow(/JoinIntroPage/);
  });
});

describe('renderPreloadScript', () => {
  const script = renderPreloadScript([{ pattern: '^/join/?$', files: ['assets/join.js'] }], '/');

  function run(pathname: string): string[] {
    document.head.innerHTML = '';
    window.history.pushState({}, '', pathname);
    window.eval(script);
    return Array.from(document.head.querySelectorAll('link[rel="modulepreload"]')).map(
      (l) => l.getAttribute('href') ?? '',
    );
  }

  it('일치하는 경로에서 modulepreload link를 넣는다', () => {
    expect(run('/join')).toEqual(['/assets/join.js']);
  });

  it('일치하지 않는 경로에서는 아무것도 넣지 않는다', () => {
    expect(run('/join/form')).toEqual([]);
    expect(run('/')).toEqual([]);
  });
});
