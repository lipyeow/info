// What search engines and AI agents get from the built site (see wiki/agents.md): most of
// them read the HTML without running JavaScript, so the build writes the content into it.
// Expected values come from the content and data, like the other tests.
import type { Browser, Page } from '@playwright/test';
import { loadSitePage } from '../../src/content/site.js';
import { components, dataTables, rowsOf, tabs } from '../spec-helpers.js';
import { expect, openSite, test } from './fixtures.js';

const { about } = loadSitePage();
const headings = components.filter((c) => c.component === 'Heading');

/** A page in its own context, kept off the network (photos and fonts just don't load). */
async function isolatedPage(browser: Browser, javaScriptEnabled = true): Promise<Page> {
  const context = await browser.newContext({ javaScriptEnabled });
  const page = await context.newPage();
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
  return page;
}

test.describe('without JavaScript', () => {
  test('the raw HTML holds the static copy, but not the email address', async ({ request }) => {
    const response = await request.get('./');
    expect(response.ok()).toBe(true);
    const html = await response.text();
    expect(html).toContain('<div id="static-content">');
    expect(html).toContain('<script type="application/ld+json">');
    expect(html).not.toContain('gmail');
  });

  test('a browser with JavaScript off shows every tab, heading and table row', async ({
    browser,
  }) => {
    const page = await isolatedPage(browser, false);
    await page.goto('./');
    const copy = page.locator('#static-content');
    await expect(copy).toBeVisible();
    await expect(page.locator('meta[name=description]')).toHaveAttribute(
      'content',
      about.description,
    );
    await expect(copy.locator('header')).toContainText(about.name);
    await expect(copy.locator('main > section > h2')).toHaveText(tabs.map((t) => t.title));
    for (const h of headings) {
      await expect(copy.locator('main').getByText(h.text, { exact: true }).first()).toBeAttached();
    }
    for (const t of dataTables) {
      await expect(copy.locator(`table#${t.id} tbody tr`)).toHaveCount(rowsOf(t).length);
    }
    await page.context().close();
  });
});

test.describe('llms.txt', () => {
  for (const file of ['llms.txt', 'llms-full.txt']) {
    test(`${file} is served as text`, async ({ request }) => {
      const response = await request.get(file);
      expect(response.ok()).toBe(true);
      expect(response.headers()['content-type']).toMatch(/^text\/plain/);
      const text = await response.text();
      expect(text.startsWith(`# ${about.name}`)).toBe(true);
      expect(text).not.toContain('gmail');
    });
  }
});

test.describe('visitors with JavaScript', () => {
  test('never see the static copy: hidden at once, removed when the app mounts', async ({
    browser,
    page,
  }) => {
    // Hold the app's script back, and look at the page meanwhile.
    const early = await isolatedPage(browser);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await early.route('**/assets/*.js', async (route) => {
      await held;
      await route.continue();
    });
    // The page doesn't finish loading while its module script is held, so don't wait for it.
    const loading = early.goto('./');
    await expect(early.locator('html')).toHaveClass(/\bjs\b/);
    await expect(early.locator('#static-content')).toBeAttached();
    await expect(early.locator('#static-content')).toBeHidden();
    release();
    await loading;
    await expect(early.locator('app-root')).toBeAttached();
    await expect(early.locator('#static-content')).toHaveCount(0);
    await early.context().close();

    // Once the app has mounted, the copy is gone.
    await openSite(page);
    await expect(page.locator('#static-content')).toHaveCount(0);
  });

  for (const [how, failure] of [
    ['fails to load', 'abort'],
    ['throws', 'throw'],
  ] as const) {
    test(`see the static copy if the app's script ${how}, not a blank page`, async ({
      browser,
    }) => {
      const page = await isolatedPage(browser);
      await page.route('**/assets/*.js', (route) =>
        failure === 'abort'
          ? route.abort()
          : route.fulfill({ contentType: 'text/javascript', body: 'throw new Error("broken");' }),
      );
      await page.goto('./');
      await expect(page.locator('#static-content')).toBeVisible();
      await expect(page.locator('html')).not.toHaveClass(/\bjs\b/);
      await page.context().close();
    });
  }
});
