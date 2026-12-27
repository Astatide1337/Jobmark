import { expect, test } from '@playwright/test';

for (const width of [390, 1280]) {
  test(`Capture statistics are readable together at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const preview = page.locator('main main');
    await expect(preview.getByRole('button', { name: 'Save entry' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await preview
      .getByText('18', { exact: true })
      .evaluate(el =>
        window.scrollBy({
          top: el.getBoundingClientRect().top - innerHeight / 2,
          behavior: 'instant',
        })
      );

    for (const [label, value] of [
      ['Activities', '42'],
      ['Days with notes', '18'],
      ['Projects', '5'],
    ]) {
      const count = preview.getByText(value, { exact: true });
      const title = count.locator('..').getByText(label, { exact: true });
      for (const text of [title, count]) {
        await expect(text).toBeVisible();
        // Visibility alone allows text to extend past an overflow boundary.
        const clipped = await text.evaluate(el => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const rect = range.getBoundingClientRect();
          let left = 0,
            top = 0,
            right = innerWidth,
            bottom = innerHeight;
          for (let parent: Element | null = el; parent; parent = parent.parentElement) {
            const style = getComputedStyle(parent);
            const box = parent.getBoundingClientRect();
            if (style.overflowX !== 'visible') {
              left = Math.max(left, box.left);
              right = Math.min(right, box.right);
            }
            if (style.overflowY !== 'visible') {
              top = Math.max(top, box.top);
              bottom = Math.min(bottom, box.bottom);
            }
          }
          return Math.max(
            left - rect.left,
            rect.right - right,
            top - rect.top,
            rect.bottom - bottom
          );
        });
        expect.soft(clipped, `${label} ${value} must fit`).toBeLessThanOrEqual(0);
      }
    }
  });
}
