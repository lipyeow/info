import { defineConfig, devices } from '@playwright/test';

// Browser tests. They run against the production build (`vite build` + `vite preview`),
// so they test exactly what gets deployed.
//
// The browser is the locally installed Google Chrome (`channel: 'chrome'`), because
// Playwright's bundled Chromium doesn't support older macOS versions such as 13.
const PORT = 4174;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}/info/`,
    channel: 'chrome',
    trace: 'retain-on-failure',
    // Fail fast when an element is missing (e.g. a renamed tab) instead of
    // waiting for the whole test timeout.
    actionTimeout: 5_000,
  },
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled' },
  },
  // One baseline folder per test file; the OS is part of the file name because
  // font rendering differs between operating systems.
  snapshotPathTemplate:
    '{testDir}/__screenshots__/{testFileName}/{arg}-{projectName}-{platform}{ext}',
  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
        viewport: { width: 1280, height: 900 },
      },
      testIgnore: /phone\.spec\.ts/,
    },
    {
      name: 'phone',
      use: { ...devices['Pixel 7'], channel: 'chrome' },
      testMatch: /(phone|visual)\.spec\.ts/,
    },
  ],
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/info/`,
    // Always build and serve fresh, so the tests check the current code. If the
    // port is busy, --strictPort makes the run fail instead of testing a stale build.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
