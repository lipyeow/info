// Desktop browser tests: header, tabs, tables and the chatbot.
//
// Every expected value is read from src/app-spec.ts and public/data (see tests/spec-helpers.ts),
// so content edits need no test changes. The tests fail only when the page stops showing what
// the spec says. Facts that must never change by accident are in content-contract.spec.ts.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import type { DataTableComponent, RichContentComponent } from '../../src/a2ui/types.js';
import {
  component,
  dataTables,
  displayedColumns,
  headings,
  markdowns,
  ofType,
  rowsOf,
  searchMatches,
  searchTermFor,
  tabOf,
  tabs,
} from '../spec-helpers.js';
import { expect, openSite, openTab, test } from './fixtures.js';

const records = (n: number) => `${n} record${n === 1 ? '' : 's'}`;
const plain = (html: string) => html.replace(/<[^>]*>/g, '').trim();

test.beforeEach(async ({ page }) => {
  await openSite(page);
});

test.describe('header', () => {
  test('shows the bio text and links from the spec', async ({ page }) => {
    const bio = component<RichContentComponent>('header-bio').htmlContent;
    const rendered = page.locator('.header-row rich-content');
    const expected = await page.evaluate((html) => {
      const div = document.createElement('div');
      div.innerHTML = html;
      return {
        text: div.textContent!.replace(/\s+/g, ' ').trim(),
        links: [...div.querySelectorAll('a')].map((a) => a.getAttribute('href')),
      };
    }, bio);
    expect((await rendered.textContent())!.replace(/\s+/g, ' ').trim()).toBe(expected.text);
    expect(await rendered.locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))).toEqual(
      expected.links
    );
  });

  test('shows the photo from the spec, loaded', async ({ page }) => {
    const [photo] = ofType('header', 'Image');
    const img = page.locator('.header-row img');
    await expect(img).toHaveAttribute('src', photo.src);
    expect(await img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  });
});

test.describe('tabs', () => {
  test('match the spec, with the first one active', async ({ page }) => {
    await expect(page.locator('.tab-bar button')).toHaveText(tabs.map((t) => t.title));
    await expect(page.locator('.tab-bar button.active')).toHaveText(tabs[0].title);
  });

  for (const { title, panelId } of tabs) {
    test(`${title}: shows its headings, text, images and tables`, async ({ page }) => {
      const panel = await openTab(page, title);
      await expect(page.locator('.tab-bar button.active')).toHaveText(title);
      await expect(page.locator('.tab-panel:visible')).toHaveCount(1);

      for (const h of ofType(panelId, 'Heading')) {
        await expect(panel.locator(`h${h.level}`, { hasText: plain(h.text) })).toBeVisible();
      }
      await expect(panel.locator('.a2ui-markdown')).toHaveCount(ofType(panelId, 'Markdown').length);
      await expect(panel.locator('data-table')).toHaveCount(ofType(panelId, 'DataTable').length);

      for (const image of ofType(panelId, 'Image')) {
        const img = panel.locator(`img[src="${image.src}"]`);
        await expect(img).toBeVisible();
        await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
      }
    });
  }
});

test.describe('tables', () => {
  // The table's element on the page: the nth <data-table> within its tab.
  async function openTable(page: Page, t: DataTableComponent) {
    const title = tabOf(t.id);
    const panel = await openTab(page, title);
    const panelId = tabs.find((x) => x.title === title)!.panelId;
    const index = ofType(panelId, 'DataTable').findIndex((c) => c.id === t.id);
    const el = panel.locator('data-table').nth(index);
    await expect(el.locator('.data-table-footer')).toBeVisible();
    return el;
  }

  for (const t of dataTables) {
    test.describe(t.id, () => {
      test('shows every row once, with the spec’s columns', async ({ page }) => {
        const el = await openTable(page, t);
        const rows = rowsOf(t);
        const shown = (await el.locator('thead th').allTextContents()).map((h) => h.replace(/[▲▼]/g, '').trim());
        expect(shown).toEqual(displayedColumns(t).map((c) => c.title));
        await expect(el.locator('tbody tr:not(.group-header)')).toHaveCount(rows.length);
        await expect(el.locator('.data-table-footer')).toHaveText(records(rows.length));
      });

      const sortCol = t.colspecs.find((c) => c.defaultSort);
      if (sortCol) {
        test(`starts sorted by ${sortCol.title}, and a header click reverses it`, async ({ page }) => {
          const el = await openTable(page, t);
          const header = el.locator('thead th', { hasText: sortCol.title });
          await expect(header.locator('.sort-indicator')).toHaveText(sortCol.defaultSort === 'desc' ? '▼' : '▲');

          // Check the order directly when the values are numbers and the table isn't grouped.
          const numeric = rowsOf(t).every((r) => typeof r[sortCol.field] === 'number');
          const column = displayedColumns(t).indexOf(sortCol) + 1;
          const values = async () =>
            (await el.locator(`tbody tr:not(.group-header) td:nth-child(${column})`).allTextContents()).map(Number);
          const sorted = (v: number[], desc: boolean) =>
            [...v].sort((a, b) => (desc ? b - a : a - b));
          if (numeric && !t.options.grouping) {
            const v = await values();
            expect(v).toEqual(sorted(v, sortCol.defaultSort === 'desc'));
          }

          await header.click();
          await expect(header.locator('.sort-indicator')).toHaveText(sortCol.defaultSort === 'desc' ? '▲' : '▼');
          if (numeric && !t.options.grouping) {
            const v = await values();
            expect(v).toEqual(sorted(v, sortCol.defaultSort !== 'desc'));
          }
        });
      }

      const term = t.options.search ? searchTermFor(t) : undefined;
      if (term) {
        test('search filters rows across columns, case-insensitively', async ({ page }) => {
          const el = await openTable(page, t);
          const expected = searchMatches(t, term);
          await el.locator('.data-table-search').fill(term.toUpperCase());
          await expect(el.locator('tbody tr:not(.group-header)')).toHaveCount(expected);
          await expect(el.locator('.data-table-footer')).toHaveText(records(expected));
          await el.locator('.data-table-search').fill('');
          await expect(el.locator('tbody tr:not(.group-header)')).toHaveCount(rowsOf(t).length);
        });
      }

      const groupCol = t.options.grouping
        ? displayedColumns(t).find((c) => c.defaultGroupOrder !== undefined)
        : undefined;
      if (groupCol) {
        test(`groups rows by ${groupCol.title}, and groups collapse on click`, async ({ page }) => {
          const el = await openTable(page, t);
          const rows = rowsOf(t);
          const groups = el.locator('tbody tr.group-header');
          await expect(groups).toHaveCount(new Set(rows.map((r) => r[groupCol.field])).size);

          const first = groups.first();
          const size = Number((await first.textContent())!.match(/\((\d+)\)/)![1]);
          await first.click();
          await expect(el.locator('tbody tr:not(.group-header)')).toHaveCount(rows.length - size);
        });
      }

      for (const linkCol of t.colspecs.filter((c) => c.link)) {
        test(`${linkCol.title} cells link to their URLs`, async ({ page }) => {
          const el = await openTable(page, t);
          const column = displayedColumns(t).indexOf(linkCol) + 1;
          const hrefs = await el
            .locator(`tbody tr:not(.group-header) td:nth-child(${column}) a`)
            .evaluateAll((as) => as.map((a) => a.getAttribute('href')));
          const prefix = linkCol.link!.prefix ?? '';
          const expected = rowsOf(t)
            .map((r) => r[linkCol.field])
            .filter(Boolean)
            .map((v) => prefix + v);
          expect([...hrefs].sort()).toEqual([...expected].sort());
        });
      }

      if (t.options.exportButton) {
        test('Export CSV downloads every row with the column titles', async ({ page }) => {
          const el = await openTable(page, t);
          const [download] = await Promise.all([
            page.waitForEvent('download'),
            el.locator('.data-table-export').click(),
          ]);
          expect(download.suggestedFilename()).toBe('export.csv');
          const csv = readFileSync((await download.path())!, 'utf8').split('\n');
          expect(csv[0]).toBe(t.colspecs.map((c) => c.title).join(','));
          expect(csv.length).toBe(rowsOf(t).length + 1);
        });
      }
    });
  }
});

test.describe('chatbot', () => {
  const ENDPOINT = 'https://llm.example.test/v1/chat/completions';

  // Answers chat requests like an OpenAI-compatible endpoint, streaming the reply
  // in two chunks. Records each request so the test can check what was sent.
  async function fakeEndpoint(page: Page, status = 200) {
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

  async function connect(page: Page) {
    const panel = await openTab(page, tabOf(ofType('root', 'Chat')[0].id));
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

    // The system prompt carries all of the site's text and data.
    const system = body.messages[0];
    expect(system.role).toBe('system');
    for (const h of headings) expect(system.content).toContain(`## ${h.text}`);
    for (const m of markdowns) expect(system.content).toContain(m.content);
    for (const t of dataTables) expect(system.content).toContain(`Data from ${t.dataUrl}`);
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
