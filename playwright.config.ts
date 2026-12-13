import { defineConfig, devices } from '@playwright/test';

// Browser tests. They run against production builds (`vite build` + `vite preview`):
// - the real site, for the functional tests, so they test exactly what gets deployed;
// - the visual build (`--mode visual`: real components and CSS, frozen sample content
//   from tests/visual/), for the screenshot tests, so content edits never change them.
//
// The browser is the locally installed Google Chrome (`channel: 'chrome'`), because
// Playwright's bundled Chromium doesn't support older macOS versions such as 13.
const PORT = 4174;
const VISUAL_PORT = 4175;

const desktop = {
  ...devices['Desktop Chrome'],
  channel: 'chrome',
  viewport: { width: 1280, height: 900 },
};
const phone = { ...devices['Pixel 7'], channel: 'chrome' };
const visualBaseURL = `http://localhost:${VISUAL_PORT}/info/`;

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
    // The visual page has frozen content, so screenshots repeat exactly: allow only a
    // few pixels, so small style changes fail (underlining one short word changes ~23).
    toHaveScreenshot: { maxDiffPixels: 10, animations: 'disabled' },
  },
  // One baseline folder per test file; the OS is part of the file name because
  // font rendering differs between operating systems.
  snapshotPathTemplate:
    '{testDir}/__screenshots__/{testFileName}/{arg}-{projectName}-{platform}{ext}',
  projects: [
    // Functional tests on the real site.
    { name: 'desktop', use: desktop, testIgnore: /(phone|visual)\.spec\.ts/ },
    { name: 'phone', use: phone, testMatch: /phone\.spec\.ts/ },
    // Screenshot tests on the frozen visual build.
    {
      name: 'visual-desktop',
      use: { ...desktop, baseURL: visualBaseURL },
      testMatch: /visual\.spec\.ts/,
    },
    {
      name: 'visual-phone',
      use: { ...phone, baseURL: visualBaseURL },
      testMatch: /visual\.spec\.ts/,
    },
  ],
  // Always build and serve fresh, so the tests check the current code. If a port is
  // busy, --strictPort makes the run fail instead of testing a stale build.
  webServer: [
    {
      command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}/info/`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `npx vite build --mode visual && npx vite preview --mode visual --port ${VISUAL_PORT} --strictPort`,
      url: visualBaseURL,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
