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

/** Parse CSV text (RFC 4180: quoted fields, "" for a quote) into rows of fields. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [[]];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const row = rows[rows.length - 1];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++; // skip the second quote of ""
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',' || ch === '\n') {
      row.push(field);
      field = '';
      if (ch === '\n') rows.push([]);
    } else {
      field += ch;
    }
  }
  rows[rows.length - 1].push(field);
  return rows;
}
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
    expect(
      await rendered.locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href'))),
    ).toEqual(expected.links);
  });

  test('shows the photo from the spec, loaded', async ({ page }) => {
    const [photo] = ofType('header', 'Image');
    const img = page.locator('.header-row img');
    await expect(img).toHaveAttribute('src', photo.src);
    await expect
      .poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth))
      .toBeGreaterThan(0);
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
        await expect
          .poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth))
          .toBeGreaterThan(0);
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

  // Columns shown as plain text (not links), as [colspec, position on the page].
  const textColumns = (t: DataTableComponent) =>
    displayedColumns(t)
      .map((c, i) => [c, i + 1] as const)
      .filter(([c]) => !c.link);

  // Each data row on the page, as the text of its plain-text cells, in spec column order.
  async function shownRows(el: import('@playwright/test').Locator, t: DataTableComponent) {
    return el.locator('tbody tr:not(.group-header)').evaluateAll(
      (trs, cols) =>
        trs.map((tr) => cols.map((i) => tr.children[i - 1]?.textContent?.trim() ?? '')),
      textColumns(t).map(([, i]) => i),
    );
  }

  // The same, expected from the data file.
  const expectedRows = (t: DataTableComponent) =>
    rowsOf(t).map((r) => textColumns(t).map(([c]) => String(r[c.field] ?? '').trim()));

  const sortKey = (row: string[]) => JSON.stringify(row);

  for (const t of dataTables) {
    test.describe(t.id, () => {
      test('shows every row once, with the spec’s columns', async ({ page }) => {
        const el = await openTable(page, t);
        const rows = rowsOf(t);
        const shown = (await el.locator('thead th').allTextContents()).map((h) =>
          h.replace(/[▲▼]/g, '').trim(),
        );
        expect(shown).toEqual(displayedColumns(t).map((c) => c.title));
        await expect(el.locator('tbody tr:not(.group-header)')).toHaveCount(rows.length);
        await expect(el.locator('.data-table-footer')).toHaveText(records(rows.length));
        // Same rows, same values: none missing, none repeated.
        const shownValues = (await shownRows(el, t)).map(sortKey).sort();
        expect(shownValues).toEqual(expectedRows(t).map(sortKey).sort());
      });

      const sortCol = t.colspecs.find((c) => c.defaultSort);
      if (sortCol) {
        test(`starts sorted by ${sortCol.title}, and a header click reverses it`, async ({
          page,
        }) => {
          const el = await openTable(page, t);
          const header = el.locator('thead th', { hasText: sortCol.title });
          const desc = sortCol.defaultSort === 'desc';
          const column = displayedColumns(t).indexOf(sortCol) + 1;
          expect(column).toBeGreaterThan(0);
          const numeric = rowsOf(t).every((r) => typeof r[sortCol.field] === 'number');

          // The values in table order, split into groups (one group if not grouped).
          const groupsOfValues = () =>
            el.locator('tbody tr').evaluateAll((trs, col) => {
              const groups: string[][] = [];
              for (const tr of trs) {
                if (tr.classList.contains('group-header')) groups.push([]);
                else {
                  if (groups.length === 0) groups.push([]);
                  groups[groups.length - 1].push(tr.children[col - 1]?.textContent?.trim() ?? '');
                }
              }
              return groups;
            }, column);

          const checkOrder = async (descending: boolean) => {
            const groups = await groupsOfValues();
            expect(groups.flat()).toHaveLength(rowsOf(t).length);
            if (!numeric) return; // only the indicator is checked for text columns
            const inOrder = (v: number[]) =>
              v.every((x, i) => i === 0 || (descending ? v[i - 1] >= x : v[i - 1] <= x));
            // Rows are in order within each group…
            for (const g of groups)
              expect(inOrder(g.map(Number)), `rows within a group`).toBe(true);
            // …and groups are in order of their largest value (e.g. most recent year).
            if (t.options.grouping) {
              const maxes = groups.map((g) => Math.max(...g.map(Number)));
              expect(inOrder(maxes), `groups by their largest ${sortCol.title}`).toBe(true);
            }
          };

          await expect(header.locator('.sort-indicator')).toHaveText(desc ? '▼' : '▲');
          await checkOrder(desc);
          await header.click();
          await expect(header.locator('.sort-indicator')).toHaveText(desc ? '▲' : '▼');
          await checkOrder(!desc);
        });
      }

      if (t.options.search) {
        test('search filters rows across columns, case-insensitively', async ({ page }) => {
          const term = searchTermFor(t);
          expect(term, 'a word that matches some rows but not all').toBeDefined();
          const el = await openTable(page, t);
          const expected = searchMatches(t, term!);
          await el.locator('.data-table-search').fill(term!.toUpperCase());
          await expect(el.locator('tbody tr:not(.group-header)')).toHaveCount(expected);
          await expect(el.locator('.data-table-footer')).toHaveText(records(expected));
          await el.locator('.data-table-search').fill('');
          await expect(el.locator('tbody tr:not(.group-header)')).toHaveCount(rowsOf(t).length);
        });

        test('search with no matches shows no rows', async ({ page }) => {
          const el = await openTable(page, t);
          await el.locator('.data-table-search').fill('zzqqxxnomatch');
          await expect(el.locator('tbody tr')).toHaveCount(0);
          await expect(el.locator('.data-table-footer')).toHaveText(records(0));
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
          const size = Number((await first.textContent())!.match(/\((\d+)\)\s*$/)![1]);
          await first.click();
          await expect(el.locator('tbody tr:not(.group-header)')).toHaveCount(rows.length - size);
          await first.click();
          await expect(el.locator('tbody tr:not(.group-header)')).toHaveCount(rows.length);
        });

        if (t.options.search) {
          test('a group collapsed during a search stays the only collapsed one', async ({
            page,
          }) => {
            const el = await openTable(page, t);
            const rows = rowsOf(t);
            // Search for one group's value, collapse that group, then clear the search.
            const value = String(rows[0][groupCol.field]);
            await el.locator('.data-table-search').fill(value);
            const group = el.locator('tbody tr.group-header', { hasText: value }).first();
            const size = rows.filter((r) => String(r[groupCol.field]) === value).length;
            await group.click();
            await el.locator('.data-table-search').fill('');
            await expect(el.locator('tbody tr.group-header')).toHaveCount(
              new Set(rows.map((r) => r[groupCol.field])).size,
            );
            await expect(el.locator('tbody tr:not(.group-header)')).toHaveCount(rows.length - size);
          });
        }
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
          const [header, ...rows] = parseCsv(readFileSync((await download.path())!, 'utf8'));
          expect(header).toEqual(t.colspecs.map((c) => c.title));
          // Every row, in file order, with every value (quoted values unquoted).
          expect(rows).toEqual(
            rowsOf(t).map((r) => t.colspecs.map((c) => String(r[c.field] ?? ''))),
          );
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
    type ChatRequest = {
      model: string;
      stream: boolean;
      messages: { role: string; content: string }[];
    };
    const requests: { headers: Record<string, string>; body: ChatRequest }[] = [];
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
    expect(body.messages[body.messages.length - 1]).toEqual({
      role: 'user',
      content: 'Where did he do his PhD?',
    });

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
