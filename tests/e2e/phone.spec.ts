// Phone-sized layout checks (runs in the "phone" project: Pixel 7 viewport).
// Tabs and images are read from the spec (tests/spec-helpers.ts).
import { ofType, tabs } from '../spec-helpers.js';
import { expect, openSite, openTab, test } from './fixtures.js';

test.beforeEach(async ({ page }) => {
  await openSite(page);
});

test('the page never scrolls sideways', async ({ page }) => {
  for (const { title } of tabs) {
    await openTab(page, title);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `horizontal overflow on ${title}`).toBeLessThanOrEqual(0);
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

test('images in the tabs fill the width', async ({ page }) => {
  const width = (await page.locator('#app').evaluate((el) => el.clientWidth)) - 16; // #app padding
  for (const { title, panelId } of tabs) {
    const images = ofType(panelId, 'Image');
    if (images.length === 0) continue;
    const panel = await openTab(page, title);
    for (const image of images) {
      const box = (await panel.locator(`img[src="${image.src}"]`).boundingBox())!;
      expect(Math.round(box.width), `${image.id} on ${title}`).toBe(width);
    }
  }
});
