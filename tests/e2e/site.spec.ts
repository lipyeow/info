// Desktop browser tests: header, tabs, tables and the chatbot.
// Expected values are computed from src/app-spec.ts and public/data, so the tests
// keep passing when content changes, but fail when the page stops showing it.
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { appSpec } from '../../src/app-spec.js';
import type { DataTableComponent, TabsComponent } from '../../src/a2ui/types.js';
import { expect, openSite, openTab, test } from './fixtures.js';

const components = appSpec.updateComponents.components;
const tabs = (components.find((c) => c.component === 'Tabs') as TabsComponent).tabs;
const table = (id: string) => components.find((c) => c.id === id) as DataTableComponent;
const rowsOf = (t: DataTableComponent): Record<string, unknown>[] =>
  JSON.parse(readFileSync(join(import.meta.dirname, '../../public/data', basename(t.dataUrl)), 'utf8'));

test.beforeEach(async ({ page }) => {
  await openSite(page);
});

test.describe('header', () => {
  test('shows the name, photo and contact links', async ({ page }) => {
    const header = page.locator('.header-row');
    await expect(header.locator('h1')).toContainText('Lipyeow Lim');
    const photo = header.locator('img');
    await expect(photo).toHaveAttribute('alt', /.+/);
    expect(await photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(header.getByRole('link', { name: /Résumé/ })).toHaveAttribute('href', /resume\.pdf$/);
    await expect(header.getByRole('link', { name: /linkedin/ })).toBeVisible();
  });
});

test.describe('tabs', () => {
  test('lists every tab from the spec, with the first one active', async ({ page }) => {
    await expect(page.locator('.tab-bar button')).toHaveText(tabs.map((t) => t.title));
    await expect(page.locator('.tab-bar button.active')).toHaveText(tabs[0].title);
  });

  const expectedHeadings: Record<string, string[]> = {
    'Computer Scientist': ['Education', 'Publications'],
    Educator: ['Student Advisees', 'Courses'],
    'Software Engineer': ['Patents', 'Projects'],
    'Martial Artist': ['I Liq Chuan', 'Kalis Illustrissimo', 'Chen Style Taijiquan'],
  };
  for (const [title, headings] of Object.entries(expectedHeadings)) {
    test(`${title} tab shows its sections`, async ({ page }) => {
      const panel = await openTab(page, title);
      await expect(page.locator('.tab-bar button.active')).toHaveText(title);
      for (const h of headings) await expect(panel.locator('h2', { hasText: h })).toBeVisible();
      await expect(page.locator('.tab-panel:visible')).toHaveCount(1);
    });
  }

  test('Martial Artist images load', async ({ page }) => {
    const panel = await openTab(page, 'Martial Artist');
    const imgs = panel.locator('img');
    await expect(imgs).toHaveCount(3);
    for (const img of await imgs.all()) {
      await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    }
  });
});

test.describe('tables', () => {
  const tables = [
    { id: 'cs-pubs', tab: 'Computer Scientist' },
    { id: 'edu-students', tab: 'Educator' },
    { id: 'edu-teaching', tab: 'Educator' },
    { id: 'swe-projects', tab: 'Software Engineer' },
  ];
  const tableIndex = (id: string) =>
    components.filter((c) => c.component === 'DataTable').findIndex((c) => c.id === id);
  const locate = (page: import('@playwright/test').Page, id: string) =>
    page.locator('data-table').nth(tableIndex(id));

  for (const { id, tab } of tables) {
    test(`${id} shows every row once, with the spec's columns`, async ({ page }) => {
      await openTab(page, tab);
      const t = table(id);
      const rows = rowsOf(t);
      const el = locate(page, id);
      const headers = (await el.locator('thead th').allTextContents()).map((h) => h.replace(/[▲▼]/g, '').trim());
      // Grouped columns move to the front (TanStack's default), in group order.
      const grouped = t.options.grouping
        ? t.colspecs
            .filter((c) => c.defaultGroupOrder !== undefined)
            .sort((a, b) => a.defaultGroupOrder! - b.defaultGroupOrder!)
        : [];
      const rest = t.colspecs.filter((c) => !grouped.includes(c));
      expect(headers).toEqual([...grouped, ...rest].map((c) => c.title));
      await expect(el.locator('tbody tr:not(.group-header)')).toHaveCount(rows.length);
      await expect(el.locator('.data-table-footer')).toHaveText(`${rows.length} records`);
    });
  }

  test('publications start sorted newest first, and a header click reverses it', async ({ page }) => {
    const el = locate(page, 'cs-pubs');
    const years = async () =>
      (await el.locator('tbody tr td:first-child').allTextContents()).map(Number);
    const desc = await years();
    expect(desc).toEqual([...desc].sort((a, b) => b - a));
    await el.locator('thead th', { hasText: 'Year' }).click();
    const asc = await years();
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
  });

  test('search filters rows across columns, case-insensitively', async ({ page }) => {
    const t = table('cs-pubs');
    const fields = t.colspecs.map((c) => c.field);
    const expected = rowsOf(t).filter((r) =>
      fields.some((f) => String(r[f] ?? '').toLowerCase().includes('vldb'))
    ).length;
    expect(expected).toBeGreaterThan(0);

    const el = locate(page, 'cs-pubs');
    await el.locator('.data-table-search').fill('VLDB');
    await expect(el.locator('tbody tr')).toHaveCount(expected);
    await expect(el.locator('.data-table-footer')).toHaveText(`${expected} record${expected === 1 ? '' : 's'}`);
    await el.locator('.data-table-search').fill('');
    await expect(el.locator('tbody tr')).toHaveCount(rowsOf(t).length);
  });

  test('courses are grouped by title and groups collapse on click', async ({ page }) => {
    await openTab(page, 'Educator');
    const rows = rowsOf(table('edu-teaching'));
    const titles = new Set(rows.map((r) => r.title));
    const el = locate(page, 'edu-teaching');
    const groups = el.locator('tbody tr.group-header');
    await expect(groups).toHaveCount(titles.size);

    const first = groups.first();
    const size = Number((await first.textContent())!.match(/\((\d+)\)/)![1]);
    await first.click();
    await expect(el.locator('tbody tr:not(.group-header)')).toHaveCount(rows.length - size);
  });

  test('link columns point at the right URLs', async ({ page }) => {
    const el = locate(page, 'cs-pubs');
    const prefix = table('cs-pubs').colspecs.find((c) => c.field === 'pdf')!.link!.prefix!;
    const hrefs = await el.locator('tbody a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    expect(hrefs.length).toBe(rowsOf(table('cs-pubs')).filter((r) => r.pdf).length);
    for (const href of hrefs) expect(href!.startsWith(prefix)).toBe(true);
  });

  test('Export CSV downloads every row with the column titles', async ({ page }) => {
    const t = table('cs-pubs');
    const el = locate(page, 'cs-pubs');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      el.locator('.data-table-export').click(),
    ]);
    expect(download.suggestedFilename()).toBe('export.csv');
    const csv = readFileSync((await download.path())!, 'utf8').split('\n');
    expect(csv[0]).toBe(t.colspecs.map((c) => c.title).join(','));
    expect(csv.length).toBe(rowsOf(t).length + 1);
  });
});

test.describe('chatbot', () => {
  const ENDPOINT = 'https://llm.example.test/v1/chat/completions';

  // Answers chat requests like an OpenAI-compatible endpoint, streaming the reply
  // in two chunks. Records each request so the test can check what was sent.
  async function fakeEndpoint(page: import('@playwright/test').Page, status = 200) {
    const requests: { headers: Record<string, string>; body: any }[] = [];
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-allow-methods': 'POST, OPTIONS',
    };
    await page.route(ENDPOINT, async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      requests.push({ headers: req.headers(), body: req.postDataJSON() });
      if (status !== 200) return route.fulfill({ status, headers: cors, body: 'quota exceeded' });
      const chunk = (text: string) =>
        `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`;
      return route.fulfill({
        status: 200,
        headers: { ...cors, 'content-type': 'text/event-stream' },
        body: chunk('He studied at **Duke') + chunk(' University**.') + 'data: [DONE]\n\n',
      });
    });
    return requests;
  }

  async function connect(page: import('@playwright/test').Page) {
    const panel = await openTab(page, 'Chat UI');
    await panel.getByPlaceholder('https://api.openai.com/v1/chat/completions').fill(ENDPOINT + '/');
    await panel.getByPlaceholder('gpt-4o-mini').fill('test-model');
    await panel.getByPlaceholder('sk-...').fill('sk-test-key');
    await panel.locator('.chat-connect-btn').click();
    return panel;
  }

  test('sends the site content and streams the reply as Markdown', async ({ page }) => {
    const requests = await fakeEndpoint(page);
    const panel = await connect(page);

    await panel.locator('.chat-textarea').fill('Where did he do his PhD?');
    await panel.locator('.chat-textarea').press('Enter');

    const reply = panel.locator('.chat-message-assistant .chat-markdown');
    await expect(reply).toHaveText('He studied at Duke University.');
    await expect(reply.locator('strong')).toHaveText('Duke University');

    expect(requests).toHaveLength(1);
    const { headers, body } = requests[0];
    expect(headers['authorization']).toBe('Bearer sk-test-key');
    expect(body.model).toBe('test-model');
    expect(body.stream).toBe(true);
    expect(body.messages.at(-1)).toEqual({ role: 'user', content: 'Where did he do his PhD?' });
    const system = body.messages[0];
    expect(system.role).toBe('system');
    expect(system.content).toContain('Online Methods for Database Optimization');
    for (const t of components.filter((c) => c.component === 'DataTable') as DataTableComponent[]) {
      expect(system.content).toContain(`Data from ${t.dataUrl}`);
    }
  });

  test('keeps settings in sessionStorage until Disconnect', async ({ page }) => {
    await fakeEndpoint(page);
    const panel = await connect(page);
    const stored = () => page.evaluate(() => sessionStorage.getItem('a2ui-chat-endpoint'));
    expect(await stored()).toBe(ENDPOINT); // trailing slash removed

    await panel.getByRole('button', { name: 'Disconnect' }).click();
    await expect(panel.locator('.chat-connect-btn')).toBeVisible();
    expect(await stored()).toBeNull();
  });

  test('shows endpoint errors in the chat', async ({ page, consoleErrors }) => {
    await fakeEndpoint(page, 429);
    const panel = await connect(page);
    await panel.locator('.chat-textarea').fill('Hello');
    await panel.locator('.chat-textarea').press('Enter');
    await expect(panel.locator('.chat-error')).toContainText('API error 429');
    // Chrome logs the failed request itself; that error is expected here.
    const expected = consoleErrors.filter((e) => e.includes('status of 429'));
    expect(expected).toHaveLength(1);
    consoleErrors.splice(consoleErrors.indexOf(expected[0]), 1);
  });
});
