// Shared setup for the browser tests.
//
// - The page reads its tables and images from its own server (/info/...), so the tests
//   check the files in this repo. Photos from the home site
//   (https://lipyeow.github.io/home/**) are answered with a local stand-in photo,
//   since those images live in another repo.
// - Google Fonts is stubbed out, so text renders in the fallback system font and
//   screenshots don't change when the web font changes or fails to load.
// - Any other request that leaves the local server is blocked and fails the test, so a
//   new external resource can't quietly make the tests depend on the network.
// - Every test fails if the page logs a console error or throws.
import { test as base, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '../..');
const STAND_IN_PHOTO = join(ROOT, 'public/img/lipyeow-20210926-c.jpg');

export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];

      // Registered first, so the specific routes below (and in tests) take precedence:
      // Playwright tries the most recently added route first.
      const blocked: string[] = [];
      await page.route(
        (url) => url.hostname !== 'localhost' && url.protocol.startsWith('http'),
        (route) => {
          blocked.push(route.request().url());
          return route.abort('blockedbyclient');
        },
      );
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });
      page.on('pageerror', (err) => errors.push(err.message));

      await page.route('https://lipyeow.github.io/home/**', (route) =>
        route.fulfill({ body: readFileSync(STAND_IN_PHOTO), contentType: 'image/jpeg' }),
      );
      await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
        route.fulfill({ body: '', contentType: 'text/css' }),
      );

      await use(errors);
      expect(blocked, 'requests to the network (route them to local files in fixtures.ts)').toEqual(
        [],
      );
      // A blocked request also logs a console error; it is already reported above.
      expect(
        errors.filter((e) => !blocked.length || !e.includes('ERR_BLOCKED_BY_CLIENT')),
        'console errors on the page',
      ).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Open the site and wait until the tables have loaded their data. */
export async function openSite(page: import('@playwright/test').Page) {
  await page.goto('./');
  await expect(page.locator('data-table .data-table-footer').first()).toBeVisible();
}

/** Click a tab by its title and return the now-visible panel. */
export async function openTab(page: import('@playwright/test').Page, title: string) {
  await page.locator('.tab-bar button', { hasText: title }).click();
  const panel = page.locator('.tab-panel.active');
  await expect(panel).toBeVisible();
  return panel;
}
