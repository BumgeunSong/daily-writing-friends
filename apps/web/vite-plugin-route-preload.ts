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
        if (!ctx.bundle) return;
        const entries = buildRoutePreloadMap(ctx.bundle as never, ROUTE_PRELOAD_RULES);
        return [
          {
            tag: 'script',
            children: renderPreloadScript(entries, base),
            injectTo: 'head-prepend',
          },
        ];
      },
    },
  };
}
