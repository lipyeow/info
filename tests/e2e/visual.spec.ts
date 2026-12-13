// Screenshot comparisons: one full-page screenshot per tab, on desktop and phone.
// They catch unintended visual changes (colors, spacing, layout).
//
// They run on the visual build (projects visual-desktop and visual-phone in
// playwright.config.ts): the real components and CSS with the frozen sample content
// in tests/visual/. So editing the site's content never changes these screenshots;
// changing its styles or components does.
//
// After an intended visual change, update the baselines and review them before committing:
//   npm run test:e2e:update
import type { TabsComponent } from '../../src/a2ui/types.js';
import { loadVisualContent } from '../../src/content/site.js';
import { expect, openSite, openTab, test } from './fixtures.js';

const tabsComponent = loadVisualContent().updateComponents.components.find(
  (c): c is TabsComponent => c.component === 'Tabs',
)!;

for (const { title: tab } of tabsComponent.tabs) {
  test(`${tab} tab looks the same`, async ({ page }) => {
    await openSite(page);
    await openTab(page, tab);
    await page.evaluate(() => document.fonts.ready);
    const slug = tab.toLowerCase().replace(/\s+/g, '-');
    await expect(page).toHaveScreenshot(`${slug}.png`, { fullPage: true });
  });
}
