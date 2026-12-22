import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

/** Set BASE_URL to test a deployed copy (e.g. https://inkstay.pages.dev) instead of a local build. */
const BASE_URL = process.env.BASE_URL;

/**
 * Tests run against the production build (`vite preview`), not the dev server,
 * because only the build carries the real Content-Security-Policy.
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: BASE_URL ?? `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // A fake camera for the Scan tool, allowed without a prompt.
        launchOptions: {
          args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
        },
      },
    },
  ],
  // Testing a deployed copy needs no local server.
  ...(BASE_URL
    ? {}
    : {
        webServer: {
          command: 'pnpm --filter @inkstay/web build && pnpm --filter @inkstay/web preview',
          url: `http://localhost:${PORT}`,
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
        },
      }),
});
