import { defineConfig, devices } from '@playwright/test';

const port = process.env.E2E_PORT ? Number(process.env.E2E_PORT) : 5174;
const baseURL = `http://localhost:${port}`;

// Ensure auth.setup.ts uses the correct origin for storageState
process.env.E2E_BASE_URL = process.env.E2E_BASE_URL || baseURL;

const NON_SPEC_PATHS = ['**/fixtures/**', '**/helpers/**', '**/*.test.ts', '**/data-flows/**'];

// Logged-out specs need an empty session. They run only in `chromium-no-auth`;
// every project that loads the saved member session must skip them.
const LOGGED_OUT_SPECS = '**/*.logged-out.spec.ts';
const authenticatedTestIgnore = [...NON_SPEC_PATHS, LOGGED_OUT_SPECS];

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  globalSetup: './tests/global-setup.ts',
  testDir: './tests',
  testIgnore: NON_SPEC_PATHS,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI
    ? [['html'], ['github'], ['json', { outputFile: 'playwright-report.json' }]]
    : 'html',

  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    ignoreHTTPSErrors: true,
  },

  timeout: process.env.CI ? 45 * 1000 : 30 * 1000,
  expect: {
    timeout: process.env.CI ? 15 * 1000 : 10 * 1000,
  },

  webServer: {
    command: `npx vite --port ${port}`,
    cwd: './apps/web',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120 * 1000,
    env: {
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0',
      // 가짜 Firebase 값. vite.config.ts가 define으로 번들에 박으므로 .env.local 없이도 뜬다.
      VITE_FIREBASE_API_KEY: 'fake-api-key-for-e2e',
      VITE_FIREBASE_AUTH_DOMAIN: 'localhost',
      VITE_FIREBASE_PROJECT_ID: 'e2e-test-project',
      VITE_FIREBASE_STORAGE_BUCKET: 'e2e-test.appspot.com',
      VITE_FIREBASE_MESSAGING_SENDER_ID: '000000000000',
      VITE_FIREBASE_APP_ID: '1:000000000000:web:0000000000000000',
      NODE_ENV: 'test',
      E2E_BASE_URL: baseURL,
    },
    stdout: 'pipe',
  },

  outputDir: 'test-results/',

  projects: [
    {
      name: 'setup',
      testMatch: /.*\.setup\.ts/,
      teardown: 'cleanup',
    },
    {
      name: 'cleanup',
      testMatch: /auth\.teardown\.ts/,
    },
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        storageState: './tests/storageState.auth.json',
      },
      testIgnore: authenticatedTestIgnore,
      dependencies: ['setup'],
    },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        storageState: './tests/storageState.auth.json',
      },
      testIgnore: authenticatedTestIgnore,
      dependencies: ['setup'],
    },
    {
      name: 'webkit',
      use: {
        ...devices['Desktop Safari'],
        storageState: './tests/storageState.auth.json',
      },
      testIgnore: authenticatedTestIgnore,
      dependencies: ['setup'],
    },
    {
      name: 'Mobile Chrome',
      use: {
        ...devices['Pixel 5'],
        storageState: './tests/storageState.auth.json',
      },
      testIgnore: authenticatedTestIgnore,
      dependencies: ['setup'],
    },
    {
      name: 'chromium-no-auth',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /.*\.logged-out\.spec\.ts/,
    },
    {
      name: 'chromium-data-flows',
      use: {
        ...devices['Desktop Chrome'],
        storageState: './tests/storageState.auth.json',
      },
      testDir: './tests/data-flows',
      testIgnore: ['**/*.non-member.spec.ts'],
      dependencies: ['setup'],
    },
    {
      name: 'chromium-non-member',
      use: {
        ...devices['Desktop Chrome'],
        storageState: './tests/storageState.non-member.json',
      },
      testDir: './tests/data-flows',
      testMatch: /.*\.non-member\.spec\.ts/,
      // A project-level testIgnore replaces the top-level one. Without this override the
      // top-level `**/data-flows/**` is inherited and this project collects nothing.
      testIgnore: ['**/*.test.ts'],
      dependencies: ['setup'],
    },
  ],
});
