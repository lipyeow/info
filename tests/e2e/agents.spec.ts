// What search engines and AI agents get from the built site (see wiki/agents.md): most of
// them read the HTML without running JavaScript, so the build writes the content into it.
// Expected values come from the content and data, like the other tests.
import { loadSitePage } from '../../src/content/site.js';
import { components, dataTables, rowsOf, tabs } from '../spec-helpers.js';
import { expect, openSite, test } from './fixtures.js';

const { about } = loadSitePage();
const headings = components.filter((c) => c.component === 'Heading');

test.describe('without JavaScript', () => {
  test('the HTML holds the content, every table row and the structured data', async ({
    request,
  }) => {
    const response = await request.get('./');
    expect(response.ok()).toBe(true);
    const html = await response.text();

    expect(html).toContain(`<meta name="description" content="${about.description}"`);
    expect(html).toContain('<script type="application/ld+json">');
    expect(html).toContain(about.name);
    for (const t of tabs) expect(html).toContain(`<section id="${t.panelId}"><h2>${t.title}</h2>`);
    for (const h of headings) expect(html).toContain(`>${h.text}</h`);
    for (const t of dataTables) {
      const table = html.slice(html.indexOf(`<table id="${t.id}">`));
      const body = table.slice(0, table.indexOf('</table>'));
      expect(body.match(/<tr>/g)?.length, t.id).toBe(rowsOf(t).length + 1);
    }
  });

  test('a browser with JavaScript off shows the static content', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    // Keep it off the network: photos from the home site and fonts are simply not loaded.
    await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
    await page.goto('./');
    await expect(page.locator('#static-content')).toBeVisible();
    await expect(page.locator('#static-content h2')).toHaveText(tabs.map((t) => t.title));
    await context.close();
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
    });
  }
});

test('visitors never see the static copy: hidden at once, removed when the app mounts', async ({
  browser,
  page,
}) => {
  // Before the app's script runs, the copy is already hidden. (A separate context, because
  // blocking the script logs errors that the shared fixture would fail on.)
  const context = await browser.newContext();
  const early = await context.newPage();
  await early.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
  await early.route('**/assets/*.js', (route) => route.abort());
  await early.goto('./');
  await expect(early.locator('html')).toHaveClass(/\bjs\b/);
  await expect(early.locator('#static-content')).toBeAttached();
  await expect(early.locator('#static-content')).toBeHidden();
  await context.close();

  // Once the app has mounted, it is gone.
  await openSite(page);
  await expect(page.locator('#static-content')).toHaveCount(0);
});
