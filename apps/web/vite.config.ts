/// <reference types="vitest/config" />
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import devLogPlugin from './vite-plugin-dev-log';
import routePreloadPlugin from './vite-plugin-route-preload';
import { resolveSentryRelease } from './src/shared/utils/sentryRelease';

/**
 * Vite 구성 파일
 * 
 * 모드(mode)와 환경 변수 설정:
 * - 기본적으로 'vite dev'는 'development' 모드로, 'vite build'는 'production' 모드로 실행됩니다.
 * - 모드는 '--mode' 옵션으로 변경할 수 있습니다. (예: vite build --mode staging)
 * - 각 모드에 따라 다른 .env 파일이 로드됩니다:
 *   - .env: 모든 모드에서 로드
 *   - .env.local: 모든 모드에서 로드 (git에서 무시됨)
 *   - .env.[mode]: 특정 모드에서만 로드 (예: .env.production)
 *   - .env.[mode].local: 특정 모드에서만 로드 (git에서 무시됨)
 * 
 * 환경 변수 우선순위:
 * 1. 명령줄에서 설정된 환경 변수 (예: VITE_SOME_KEY=123 vite build)
 * 2. 모드별 .env 파일 (.env.[mode])
 * 3. 일반 .env 파일 (.env)
 * 
 * NODE_ENV와 모드는 서로 다른 개념입니다:
 * - NODE_ENV는 'production' 또는 'development'로 설정되며 import.meta.env.PROD/DEV에 영향을 줍니다.
 * - 모드는 임의의 값(production, development, staging 등)이 될 수 있으며 import.meta.env.MODE에 반영됩니다.
 */
// Loud banner on every Vite startup so anyone running `pnpm dev` (no `:local`
// suffix) instantly sees they are pointed at a non-local Supabase. Loud here
// is better than silent + a surprised "wait, did I just smoke-test against
// prod?" later. Compares the host against the loopback addresses used by
// `supabase start`; anything else is treated as non-local and gets a banner.
const LOCAL_SUPABASE_HOSTS = new Set(['127.0.0.1', 'localhost', '0.0.0.0']);

function isLocalSupabaseUrl(url: string): boolean {
  if (!url) return false;
  try {
    return LOCAL_SUPABASE_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

function logSupabaseTarget(url: string, mode: string): void {
  if (!url) {
    console.warn(`\n  ⚠️  VITE_SUPABASE_URL is empty (mode: ${mode}). Supabase calls will fail.\n`);
    return;
  }
  if (isLocalSupabaseUrl(url)) {
    console.log(`  🟢 Supabase target: ${url}  (LOCAL, mode: ${mode})\n`);
    return;
  }
  console.warn(
    `\n  🔴 Supabase target: ${url}  (NON-LOCAL, mode: ${mode})\n` +
      `      Reads and writes will hit this URL. If you meant to use local Supabase,\n` +
      `      stop and run \`pnpm --filter web dev:local\` instead.\n`,
  );
}

function readLocalGitSha(): string | undefined {
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  } catch {
    return undefined;
  }
}

export default defineConfig(({ mode }) => {
  // 환경 변수 로드 - 모노레포 루트의 .env 파일에서 로드
  // pnpm --filter web dev 실행 시 cwd가 apps/web/이므로 루트를 명시적으로 지정
  const monorepoRoot = path.resolve(__dirname, '../..');
  const env = loadEnv(mode, monorepoRoot, '');
  
  // 환경 변수 설정 - 로컬 .env 파일 또는 CI/CD 환경 변수 사용
  const getEnvVariable = (key: string) => {
    // 로컬 .env 파일에서 로드된 값이 있으면 사용
    if (env[key]) {
      return env[key];
    }
    // 없으면 process.env에서 가져옴 (GitHub Actions/Firebase Hosting)
    return process.env[key] || '';
  };
  
  // Firebase 설정 변수
  const firebaseConfig = {
    apiKey: getEnvVariable('VITE_FIREBASE_API_KEY'),
    authDomain: getEnvVariable('VITE_FIREBASE_AUTH_DOMAIN'),
    projectId: getEnvVariable('VITE_FIREBASE_PROJECT_ID'),
    storageBucket: getEnvVariable('VITE_FIREBASE_STORAGE_BUCKET'),
    messagingSenderId: getEnvVariable('VITE_FIREBASE_MESSAGING_SENDER_ID'),
    appId: getEnvVariable('VITE_FIREBASE_APP_ID'),
  };
  
  // Sentry 설정 변수
  const sentryAuthToken = getEnvVariable('SENTRY_AUTH_TOKEN');
  
  // 개발 환경 여부 확인
  // 참고: mode === 'development'는 import.meta.env.MODE === 'development'와 동일하지만
  // import.meta.env.DEV는 NODE_ENV에 따라 결정됩니다
  const isProduction = mode === 'production';

  // 업로드 여부는 토큰 유무가 아니라 CI 신호로만 정한다. 로컬 .env에 토큰이 있어도 운영 Sentry에 쓰지 않는다.
  const isCi = process.env.CI === 'true';

  // 플러그인과 SDK가 같은 릴리스 이름을 쓰도록 여기서 한 번만 계산한다.
  // 값이 없으면 릴리스를 설정하지 않는다(빌드는 실패시키지 않는다).
  const sentryRelease = isProduction
    ? resolveSentryRelease({
        ciSha: getEnvVariable('SENTRY_RELEASE_SHA'),
        localSha: readLocalGitSha(),
      })
    : undefined;
  
  // Firebase 에뮬레이터 사용 여부
  // 이 설정은 모드별로 다르게 구성할 수 있습니다 (예: .env.development에서는 true, .env.production에서는 false)
  const useFirebaseEmulator = getEnvVariable('VITE_USE_FIREBASE_EMULATOR') === 'true';
  
  console.log(`Building for ${mode} mode`);
  console.log(`Firebase emulator: ${useFirebaseEmulator ? 'enabled' : 'disabled'}`);
  logSupabaseTarget(getEnvVariable('VITE_SUPABASE_URL'), mode);
  
  return {
    envDir: monorepoRoot,
    build: {
      sourcemap: true,
      rollupOptions: {
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom', 'react-router-dom'],
            'firebase-vendor': ['firebase/app'],
            'sentry-vendor': ['@sentry/react'],
            'supabase-vendor': ['@supabase/supabase-js'],
          }
        }
      },
      chunkSizeWarningLimit: 500,
      target: 'es2020',
      // Native modulepreload is supported by es2020 targets; the polyfill ships
      // an extra inline script in the HTML for unsupported browsers we don't ship to.
      modulePreload: { polyfill: false },
    },
    esbuild: {
      // 119 console.* call sites in src/. Drop them in the production build so
      // they don't ship to users (Sentry already captures error context).
      // Skip in non-production modes so Vitest can transform source with
      // console.* intact — otherwise tests that assert on console output
      // (e.g. executeTrackedWrite slow-write warning) silently never fire.
      drop: isProduction ? ['console', 'debugger'] : [],
    },
    test: {
      globals: true,
      projects: [
        {
          extends: true,
          test: {
            name: 'unit-node',
            environment: 'node',
            include: ['src/**/*.{test,spec}.{js,ts}'],
            exclude: ['src/**/*.integration.test.{ts,tsx}'],
            setupFiles: ['./src/setupTest.ts'],
          },
        },
        {
          extends: true,
          test: {
            name: 'unit',
            environment: 'jsdom',
            include: ['src/**/*.{test,spec}.{jsx,tsx}'],
            exclude: ['src/**/*.integration.test.{ts,tsx}'],
            setupFiles: ['./src/setupTest.ts'],
          },
        },
        {
          extends: true,
          test: {
            name: 'integration',
            environment: 'jsdom',
            include: ['src/**/*.integration.test.{ts,tsx}'],
            setupFiles: ['./src/setupTest.ts', './src/setupTest.integration.ts'],
          },
        },
      ],
      coverage: {
        provider: 'v8',
        reporter: ['text', 'json-summary', 'json', 'lcov'],
        reportOnFailure: true,
        exclude: ['node_modules/', 'src/setupTest.ts', 'src/setupTest.integration.ts']
      },
      deps: {
        inline: ['chai', '@testing-library/jest-dom']
      }
    },
    optimizeDeps: {
      esbuildOptions: {
        target: 'es2020'
      }
    },
    plugins: [
      react(),
      devLogPlugin(),
      routePreloadPlugin(),
      // 프로덕션 빌드에서 __e2e-login.html 제외
      // generateBundle은 public/ 파일을 보지 못하므로 closeBundle에서 직접 삭제
      ...(isProduction
        ? [{
            name: 'exclude-e2e-login',
            closeBundle() {
              const filePath = path.resolve(__dirname, 'dist', '__e2e-login.html');
              if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
                console.log('Excluded __e2e-login.html from production build');
              }
            },
          }]
        : []),
      // Sentry 플러그인: CI에서 토큰·릴리스 이름이 있는 프로덕션 빌드일 때만 활성화
      // errorHandler는 writeBundle의 릴리스 파이프라인(릴리스 생성, 소스맵 업로드, 커밋 연결,
      // 완료 처리, 배포 기록)과 옵션 검증 실패만 받아 경고로 바꾼다. 다른 훅의 실패는 덮지 않는다.
      // include는 dist/assets만 올린다(mockServiceWorker.js 등 public 파일 제외).
      // 업로드 이름이 배포 URL(/assets/...)과 맞도록 urlPrefix를 붙인다.
      // 공개 .map은 지우지 않는다. 업로드는 추가로만 한다.
      ...(isCi && sentryAuthToken && sentryRelease && isProduction
        ? [sentryVitePlugin({
            authToken: sentryAuthToken,
            org: 'bumgeun-song',
            project: 'daily-writing-friends',
            release: sentryRelease,
            include: [path.resolve(__dirname, 'dist', 'assets')],
            urlPrefix: '~/assets',
            setCommits: { auto: true, ignoreMissing: true, ignoreEmpty: true },
            deploy: { env: 'production' },
            telemetry: false,
            errorHandler: (err: Error) => {
              console.warn(`[sentry] release pipeline failed, continuing build: ${err.message}`);
            },
          })]
        : []),
    ],
    define: {
      // 클라이언트 코드에서 사용할 환경 변수 정의
      // Vite는 기본적으로 import.meta.env를 통해 VITE_ 접두사가 있는 환경 변수를 노출합니다
      // 여기서는 firebaseConfig 객체에서 가져온 값으로 명시적으로 정의합니다
      'import.meta.env.VITE_FIREBASE_API_KEY': JSON.stringify(firebaseConfig.apiKey),
      'import.meta.env.VITE_FIREBASE_AUTH_DOMAIN': JSON.stringify(firebaseConfig.authDomain),
      'import.meta.env.VITE_FIREBASE_PROJECT_ID': JSON.stringify(firebaseConfig.projectId),
      'import.meta.env.VITE_FIREBASE_STORAGE_BUCKET': JSON.stringify(firebaseConfig.storageBucket),
      'import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID': JSON.stringify(firebaseConfig.messagingSenderId),
      'import.meta.env.VITE_FIREBASE_APP_ID': JSON.stringify(firebaseConfig.appId),
      'import.meta.env.VITE_USE_FIREBASE_EMULATOR': JSON.stringify(useFirebaseEmulator),
      'import.meta.env.VITE_SENTRY_RELEASE': JSON.stringify(sentryRelease ?? ''),
      
      // NODE_ENV 값은 여전히 필요할 수 있으므로 유지
      'process.env.NODE_ENV': JSON.stringify(mode),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
        '@board': path.resolve(__dirname, './src/board'),
        '@post': path.resolve(__dirname, './src/post'),
        '@comment': path.resolve(__dirname, './src/comment'),
        '@draft': path.resolve(__dirname, './src/draft'),
        '@notification': path.resolve(__dirname, './src/notification'),
        '@user': path.resolve(__dirname, './src/user'),
        '@shared': path.resolve(__dirname, './src/shared'),
        '@login': path.resolve(__dirname, './src/login'),
        '@stats': path.resolve(__dirname, './src/stats'),
        '#minpath': path.resolve(__dirname, 'node_modules/vfile/lib/minpath.browser.js'),
        '#minproc': path.resolve(__dirname, 'node_modules/vfile/lib/minproc.browser.js'),
        '#minurl': path.resolve(__dirname, 'node_modules/vfile/lib/minurl.browser.js'),
      },
    },
  };
});
