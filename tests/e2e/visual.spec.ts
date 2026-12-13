// Screenshot comparisons: one full-page screenshot per tab, on desktop and phone.
// They catch unintended visual changes (colors, spacing, layout).
//
// After an intended visual change, update the baselines and review them before committing:
//   npm run test:e2e:update
import { expect, openSite, openTab, test } from './fixtures.js';

const TABS = ['Computer Scientist', 'Educator', 'Software Engineer', 'Martial Artist', 'Chat UI'];

for (const tab of TABS) {
  test(`${tab} tab looks the same`, async ({ page }) => {
    await openSite(page);
    await openTab(page, tab);
    await page.evaluate(() => document.fonts.ready);
    const slug = tab.toLowerCase().replace(/\s+/g, '-');
    await expect(page).toHaveScreenshot(`${slug}.png`, { fullPage: true });
  });
}
