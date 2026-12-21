import type { Page } from '@playwright/test';
import { test, expect } from './support/extension';
import { openApp, seed, row, go, listed } from './support/app';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const ext = (n: number) => ['png', 'jpg', 'webp'][n % 3];
/** The seeded photos/ media whose names contain "img2", in natural name order. */
const img2Names = [
  ...[2, ...Array.from({ length: 10 }, (_, i) => 20 + i)].map((n) => `img${n}.${ext(n)}`),
  'img25-clip.webm',
].sort((a, b) => collator.compare(a, b));

const counter = (page: Page) => page.getByTestId('lightbox-counter');
const name = (page: Page) => page.getByTestId('lightbox-name');

async function openFiltered(page: Page, filter: string, first: string) {
  await go(page, 'photos');
  await page.getByTestId('filter').fill(filter);
  await row(page, first).dblclick();
  await expect(page.getByTestId('lightbox')).toBeVisible();
  await expect(name(page)).toHaveText(first);
}

test('M-1…M-3: opens at the item; ← → follow the list sort and filter; Home/End; no wrap', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await openFiltered(page, 'img2', img2Names[0]!);
  await expect(counter(page)).toHaveText(`1 / ${img2Names.length}`);
  const seen = [img2Names[0]];
  for (let i = 1; i < img2Names.length; i++) {
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText(`${i + 1} / ${img2Names.length}`);
    seen.push((await name(page).textContent()) ?? '');
  }
  expect(seen).toEqual(img2Names);
  expect(seen).toContain('img25-clip.webm'); // images and videos are mixed
  await page.keyboard.press('ArrowRight'); // wrap is off: stays at the end
  await expect(counter(page)).toHaveText(`${img2Names.length} / ${img2Names.length}`);
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  await page.keyboard.press('Home');
  await expect(name(page)).toHaveText(img2Names[0]!);
  await page.keyboard.press('End');
  await expect(name(page)).toHaveText(img2Names.at(-1)!);
  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(name(page)).toHaveText(img2Names.at(-2)!);

  // Reverse the sort: the lightbox order follows.
  await page.keyboard.press('Escape');
  await page.getByTestId('sort-name').click();
  await listed(page);
  await row(page, img2Names.at(-1)!).dblclick();
  await expect(counter(page)).toHaveText(`1 / ${img2Names.length}`);
  await page.keyboard.press('ArrowRight');
  await expect(name(page)).toHaveText(img2Names.at(-2)!);
  expect(consoleErrors).toEqual([]);
});

test('M-4: video autoplays, Space toggles, Shift+→ seeks, leaving frees the element', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'media');
  await row(page, 'clip.webm').dblclick();
  const video = page.getByTestId('video-view');
  await expect(video).toBeVisible();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);
  await page.keyboard.press(' ');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await video.evaluate((v: HTMLVideoElement) => (v.currentTime = 0));
  await page.keyboard.press('Shift+ArrowRight');
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(1);
  // Plain → navigates (not seek) even with the video focused.
  await video.focus();
  await page.keyboard.press('ArrowRight');
  await expect(name(page)).toHaveText('clip2.webm');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(name(page)).toHaveText('clip.mp4');
  // Only the current video element exists; the previous one was torn down.
  await expect(page.locator('[data-testid="lightbox"] video')).toHaveCount(1);
  expect(consoleErrors).toEqual([]);
});

test('M-5: fit by default, Z/double-click 100%, wheel zoom, drag pan, R rotates the view', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await openFiltered(page, 'img1', 'img1.jpg');
  const stage = page.getByTestId('image-stage');
  await expect(stage).toHaveAttribute('data-zoom', 'fit');
  await page.keyboard.press('z');
  await expect(stage).toHaveAttribute('data-zoom', '100');
  await stage.dblclick();
  await expect(stage).toHaveAttribute('data-zoom', 'fit');
  await stage.hover();
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => Number(await stage.getAttribute('data-zoom'))).toBeGreaterThan(100);
  const before = await page.getByTestId('image-view').evaluate((i) => i.style.transform);
  const box = (await stage.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 40, { steps: 4 });
  await page.mouse.up();
  const after = await page.getByTestId('image-view').evaluate((i) => i.style.transform);
  expect(after).not.toBe(before);
  await page.keyboard.press('r');
  await expect(stage).toHaveAttribute('data-rotation', '90');
  // Navigating resets the view.
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('image-stage')).toHaveAttribute('data-zoom', 'fit');
  await expect(page.getByTestId('image-stage')).toHaveAttribute('data-rotation', '0');
  expect(consoleErrors).toEqual([]);
});

test('M-6/M-7: preloads neighbours and keeps at most ±2 object URLs over a 52-item walk', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  test.setTimeout(120_000);
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'photos');
  await row(page, 'img1.jpg').dblclick();
  await expect(counter(page)).toHaveText('1 / 52');
  // The next image is loaded ahead of time.
  await expect.poll(() => page.evaluate(() => window.__tabletop!.liveObjectUrls())).toBe(2);
  let max = 0;
  for (let i = 1; i < 52; i++) {
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText(`${i + 1} / 52`);
    max = Math.max(max, await page.evaluate(() => window.__tabletop!.liveObjectUrls()));
  }
  expect(max).toBeLessThanOrEqual(5);
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.__tabletop!.liveObjectUrls())).toBe(0);
  expect(consoleErrors).toEqual([]);
});

test('M-9: I info, F fullscreen, Ctrl+Enter new tab, Esc returns focus to the item', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  const rootId = await seed(page);
  await openFiltered(page, 'img1', 'img1.jpg');
  await page.keyboard.press('ArrowRight');
  await expect(name(page)).toHaveText('img10.jpg');
  await page.keyboard.press('i');
  await expect(page.getByTestId('lightbox-info')).toContainText('320 × 240');
  await expect(page.getByTestId('lightbox-info')).toContainText('photos/img10.jpg');
  await page.keyboard.press('i');
  await expect(page.getByTestId('lightbox-info')).toHaveCount(0);
  await page.keyboard.press('f');
  await expect
    .poll(() =>
      page.evaluate(() => document.fullscreenElement?.getAttribute('data-testid') ?? null),
    )
    .toBe('lightbox');
  await page.keyboard.press('f');
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();

  const next = context.waitForEvent('page');
  await page.keyboard.press('Control+Enter');
  const tab = await next;
  expect(new URL(tab.url()).searchParams.get('path')).toBe('photos/img10.jpg');
  expect(new URL(tab.url()).searchParams.get('root')).toBe(rootId);
  await page.bringToFront();

  await page.getByTestId('lightbox').focus();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('lightbox')).toHaveCount(0);
  await expect(page.getByTestId('file-list')).toBeFocused();
  await expect(row(page, 'img10.jpg')).toHaveClass(/focused/);
  await expect(row(page, 'img10.jpg')).toHaveAttribute('aria-selected', 'true');
  expect(consoleErrors).toEqual([]);
});

test('M-10: viewer.html navigates ← → over the folder and keeps the item across reload', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  const rootId = await seed(page);
  const viewer = await context.newPage();
  await viewer.goto(
    `chrome-extension://${extensionId}/viewer.html?root=${rootId}&path=${encodeURIComponent('photos/img1.jpg')}`,
  );
  await expect(viewer.getByTestId('lightbox-counter')).toHaveText('1 / 52');
  await viewer.keyboard.press('ArrowRight');
  await expect(viewer.getByTestId('lightbox-name')).toHaveText('img2.webp');
  await expect(viewer).toHaveURL(/[?&]path=photos%2Fimg2\.webp/);
  await viewer.reload();
  await expect(viewer.getByTestId('lightbox-name')).toHaveText('img2.webp');
  await expect(viewer.getByTestId('lightbox-counter')).toHaveText('2 / 52');
  await expect(viewer).toHaveTitle('img2.webp – TableTop');
  // No close button in the standalone viewer.
  await expect(viewer.getByRole('button', { name: 'Close' })).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});
