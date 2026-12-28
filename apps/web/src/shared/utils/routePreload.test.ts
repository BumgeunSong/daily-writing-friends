import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  ROUTE_PRELOAD_RULES,
  buildRoutePreloadMap,
  renderPreloadScript,
  type BundleChunk,
  type RoutePreloadRule,
} from './routePreload';

function chunk(fileName: string, overrides: Partial<BundleChunk> = {}): BundleChunk {
  return {
    type: 'chunk',
    fileName,
    moduleIds: [],
    imports: [],
    isEntry: false,
    ...overrides,
  } as BundleChunk;
}

function bundleOf(...chunks: BundleChunk[]) {
  return Object.fromEntries(chunks.map((c) => [c.fileName, c]));
}

const joinRule: RoutePreloadRule = {
  routePath: 'join',
  pattern: '^/join/?$',
  sources: ['/login/components/JoinIntroPage.tsx'],
};

const byLocale = (a: string, b: string) => a.localeCompare(b);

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

    const [entry] = buildRoutePreloadMap(bundle, [joinRule], vi.fn());

    expect(entry.pattern).toBe(joinRule.pattern);
    expect(entry.files.sort(byLocale)).toEqual(['assets/dep-a.js', 'assets/dep-b.js', 'assets/join.js']);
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

    const [entry] = buildRoutePreloadMap(bundle, [joinRule], vi.fn());

    expect(entry.files.sort(byLocale)).toEqual(['assets/dep-a.js', 'assets/join.js']);
  });

  it('순환 import에서도 끝난다', () => {
    const bundle = bundleOf(
      chunk('assets/join.js', {
        moduleIds: ['/src/login/components/JoinIntroPage.tsx'],
        imports: ['assets/a.js'],
      }),
      chunk('assets/a.js', { imports: ['assets/join.js'] }),
    );

    const [entry] = buildRoutePreloadMap(bundle, [joinRule], vi.fn());

    expect(entry.files.sort(byLocale)).toEqual(['assets/a.js', 'assets/join.js']);
  });

  it('소스 chunk를 찾지 못하면 경고하고 그 규칙만 건너뛴다', () => {
    const bundle = bundleOf(
      chunk('assets/index.js', { isEntry: true }),
      chunk('assets/login.js', { moduleIds: ['/src/login/components/LoginPage.tsx'] }),
    );
    const loginRule: RoutePreloadRule = {
      routePath: 'login',
      pattern: '^/login/?$',
      sources: ['/login/components/LoginPage.tsx'],
    };
    const warn = vi.fn();

    const entries = buildRoutePreloadMap(bundle, [joinRule, loginRule], warn);

    expect(entries.map((e) => e.pattern)).toEqual([loginRule.pattern]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('JoinIntroPage'));
  });
});

describe('ROUTE_PRELOAD_RULES', () => {
  const matches = (pathname: string) =>
    ROUTE_PRELOAD_RULES.filter((r) => new RegExp(r.pattern).test(pathname)).map((r) => r.routePath);

  it.each([
    ['/join', 'join'],
    ['/join/', 'join'],
    ['/login', 'login'],
    ['/login/', 'login'],
    ['/preview', 'preview'],
    ['/preview/', 'preview'],
    ['/board/abc', 'board/:boardId'],
    ['/board/abc/', 'board/:boardId'],
  ])('%s는 %s 규칙에만 일치한다', (pathname, routePath) => {
    expect(matches(pathname)).toEqual([routePath]);
  });

  it.each(['/', '/joined', '/join/form', '/boards', '/board', '/board/x/post/y', '/preview/post/p1', '/Join'])(
    '%s는 어떤 규칙에도 일치하지 않는다',
    (pathname) => {
      expect(matches(pathname)).toEqual([]);
    },
  );

  it('로그인 상태에 따라 낭비되는 규칙만 audience를 가진다', () => {
    const audiences = Object.fromEntries(ROUTE_PRELOAD_RULES.map((r) => [r.routePath, r.audience]));
    expect(audiences).toEqual({
      join: undefined,
      login: 'signed-out',
      preview: undefined,
      'board/:boardId': 'signed-in',
    });
  });

  describe('router.tsx와 이어진다', () => {
    const routerSource = readFileSync(resolve(__dirname, '../../router.tsx'), 'utf8');

    it.each(ROUTE_PRELOAD_RULES.map((r) => [r.routePath, r] as const))(
      '%s 경로가 라우트 정의에 있다',
      (routePath) => {
        expect(routerSource).toContain(`path: '${routePath}',`);
      },
    );

    it.each(ROUTE_PRELOAD_RULES.flatMap((r) => r.sources.map((s) => [s] as const)))(
      '%s 모듈이 router.tsx에서 동적 import된다',
      (source) => {
        const specifier = `@${source.replace(/\.tsx?$/, '')}`;
        expect(routerSource).toContain(`import('${specifier}')`);
      },
    );
  });
});

describe('renderPreloadScript', () => {
  const script = renderPreloadScript(
    [
      { pattern: '^/join/?$', files: ['assets/join.js'] },
      { pattern: '^/board/[^/]+/?$', files: ['assets/board.js'], audience: 'signed-in' },
      { pattern: '^/login/?$', files: ['assets/login.js'], audience: 'signed-out' },
    ],
    '/',
  );

  function run(pathname: string, signedIn = false): string[] {
    document.head.innerHTML = '';
    window.localStorage.clear();
    if (signedIn) window.localStorage.setItem('currentUser', '{}');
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

  it('signed-in 규칙은 로그인 신호가 없으면 건너뛴다', () => {
    expect(run('/board/b1', false)).toEqual([]);
    expect(run('/board/b1', true)).toEqual(['/assets/board.js']);
  });

  it('signed-out 규칙은 로그인 신호가 있으면 건너뛴다', () => {
    expect(run('/login', true)).toEqual([]);
    expect(run('/login', false)).toEqual(['/assets/login.js']);
  });
});
