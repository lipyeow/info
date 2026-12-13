// Phone-sized layout checks (runs in the "phone" project: Pixel 7 viewport).
import { expect, openSite, openTab, test } from './fixtures.js';

test.beforeEach(async ({ page }) => {
  await openSite(page);
});

test('the page never scrolls sideways', async ({ page }) => {
  for (const tab of ['Computer Scientist', 'Educator', 'Software Engineer', 'Martial Artist', 'Chat UI']) {
    await openTab(page, tab);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow, `horizontal overflow on ${tab}`).toBeLessThanOrEqual(0);
  }
});

test('the header stacks, with a small centered portrait', async ({ page }) => {
  const img = page.locator('.header-row img');
  const box = (await img.boundingBox())!;
  const width = page.viewportSize()!.width;
  expect(box.width).toBe(180);
  expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(2);
  const name = (await page.locator('.header-row h1').boundingBox())!;
  expect(name.y).toBeGreaterThan(box.y + box.height);
});

test('other images fill the width', async ({ page }) => {
  const panel = await openTab(page, 'Martial Artist');
  const width = (await page.locator('#app').evaluate((el) => el.clientWidth)) - 16; // #app padding
  for (const img of await panel.locator('img').all()) {
    expect(Math.round((await img.boundingBox())!.width)).toBe(width);
  }
});
