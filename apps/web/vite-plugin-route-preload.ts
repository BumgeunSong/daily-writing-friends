import type { Plugin } from 'vite';
import {
  ROUTE_PRELOAD_RULES,
  buildRoutePreloadMap,
  renderPreloadScript,
} from './src/shared/utils/routePreload';

/**
 * 프로덕션 빌드에서 경로별 라우트 chunk를 modulepreload하는 인라인 스크립트를 head에 넣는다.
 * chunk 파일 이름은 해시가 붙어 빌드마다 바뀌므로 번들을 보고 계산한다.
 */
export default function routePreloadPlugin(): Plugin {
  let base = '/';
  return {
    name: 'route-preload',
    apply: 'build',
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const warn = (message: string) => console.warn(`[route-preload] ${message}`);
        if (!ctx.bundle) return;
        const entries = buildRoutePreloadMap(ctx.bundle, ROUTE_PRELOAD_RULES, warn);
        return [
          {
            tag: 'script',
            children: renderPreloadScript(entries, base),
            // 'head'는 진입 모듈 script와 vendor preload 뒤에 붙는다. 진입 JS 다운로드를 앞지르지 않게 한다.
            // charset meta보다 뒤라서 첫 1024바이트 규칙도 지킨다.
            injectTo: 'head',
          },
        ];
      },
    },
  };
}
