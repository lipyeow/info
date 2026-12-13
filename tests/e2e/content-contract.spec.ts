// CONTENT CONTRACT
//
// The few facts about the site that must never change by accident. Every other test reads
// its expected values from src/app-spec.ts and public/data, so routine content edits (new
// rows, reworded text, renamed headings, new sections) need no test changes.
//
// These checks are written out by hand on purpose: if one fails, either something was
// removed by mistake, or you changed the site's structure deliberately. In the second case,
// update this file in the same commit and say so in the commit message.
import { expect, openSite, openTab, test } from './fixtures.js';

const NAME = 'Lipyeow Lim';

const TABS = ['Computer Scientist', 'Educator', 'Software Engineer', 'Martial Artist', 'Chat UI'];

// Each table, by the tab it is on and the heading just above it.
const TABLES = [
  { tab: 'Computer Scientist', heading: 'Publications' },
  { tab: 'Educator', heading: 'Student Advisees' },
  { tab: 'Educator', heading: 'Courses' },
  { tab: 'Software Engineer', heading: 'Projects' },
];

test.beforeEach(async ({ page }) => {
  await openSite(page);
});

test('the header shows the name, a photo and the résumé link', async ({ page }) => {
  const header = page.locator('.header-row');
  await expect(header.locator('h1')).toContainText(NAME);
  await expect(header.locator('img')).toBeVisible();
  await expect(header.getByRole('link', { name: /Résumé/ })).toBeVisible();
});

test('the tabs are exactly these, in this order', async ({ page }) => {
  await expect(page.locator('.tab-bar button')).toHaveText(TABS);
});

for (const { tab, heading } of TABLES) {
  test(`${tab} has the ${heading} table, with rows`, async ({ page }) => {
    const panel = await openTab(page, tab);
    const h = panel.locator('h2', { hasText: heading });
    await expect(h).toBeVisible();
    // The table directly after the heading (not just the next table on the page).
    const table = h.locator('xpath=following-sibling::*[1][self::data-table]');
    await expect(table, `a table directly below "${heading}"`).toHaveCount(1);
    await expect(table.locator('tbody tr').first()).toBeVisible();
  });
}

test('the Chat UI tab offers the chatbot', async ({ page }) => {
  const panel = await openTab(page, 'Chat UI');
  await expect(panel.locator('.chat-connect-btn')).toBeVisible();
});
