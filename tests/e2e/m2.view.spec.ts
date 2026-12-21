import type { Page } from '@playwright/test';
import { test, expect } from './support/extension';
import { openApp, seed, row, go, listed, writeOpfs } from './support/app';

async function openInApp(page: Page, name: string) {
  // Rows outside the virtual window aren't in the DOM: narrow the list with the filter first.
  if ((await row(page, name).count()) === 0) await page.getByTestId('filter').fill(name);
  await row(page, name).dblclick();
  // Since M3, images and videos open in the lightbox; other files in the viewer overlay.
  const title = page.getByTestId('viewer-title').or(page.getByTestId('lightbox-name'));
  await expect(title).toHaveText(name);
}

async function closeViewer(page: Page) {
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('viewer-overlay')).toHaveCount(0);
  await expect(page.getByTestId('lightbox')).toHaveCount(0);
  await expect(page.getByTestId('file-list')).toBeFocused();
}

test('text and code open in the in-app viewer with highlighting; HTML is shown as source (§7.1, §7.2)', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'docs');
  await openInApp(page, 'script.ts');
  await expect(page.getByTestId('text-view')).toHaveAttribute('data-highlighted', 'true');
  await expect(page.locator('.hljs-keyword').first()).toBeVisible();
  await closeViewer(page);
  // Esc returns focus to the list, on the same item.
  await expect(page.getByTestId('file-list')).toBeFocused();
  await expect(row(page, 'script.ts')).toHaveClass(/focused/);

  await openInApp(page, 'page.html');
  await expect(page.getByTestId('text-view')).toContainText('<script>alert(1)</script>');
  expect(await page.locator('.viewer-body h1').count()).toBe(0);
  await closeViewer(page);

  await page.keyboard.press('Home');
  await page.keyboard.press('Enter'); // data.json
  await expect(page.getByTestId('viewer-title')).toHaveText('data.json');
  await expect(page.getByTestId('text-view')).toContainText('"TableTop"');
  expect(consoleErrors).toEqual([]);
});

test('images, SVG via <img>, audio, video, PDF (§7.2)', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'photos');
  await openInApp(page, 'img1.jpg');
  const img = page.getByTestId('image-view');
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(320);
  expect(await img.getAttribute('src')).toMatch(/^blob:/);
  await closeViewer(page);
  await openInApp(page, 'vector.svg');
  await expect
    .poll(() => page.getByTestId('image-view').evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBe(120);
  expect(await page.locator('.viewer-body svg').count()).toBe(0); // never inlined
  await closeViewer(page);

  await go(page, 'media');
  await openInApp(page, 'tone.wav');
  await expect(page.getByTestId('audio-view')).toBeVisible();
  await expect
    .poll(() => page.getByTestId('audio-view').evaluate((el: HTMLAudioElement) => el.readyState))
    .toBeGreaterThan(0);
  await closeViewer(page);

  await openInApp(page, 'clip.webm');
  await expect(page.getByTestId('video-view')).toBeVisible();
  await expect
    .poll(() => page.getByTestId('video-view').evaluate((el: HTMLVideoElement) => el.readyState))
    .toBeGreaterThan(0);
  await expect(page.getByTestId('codec-error')).toHaveCount(0);
  await closeViewer(page);

  await go(page, 'docs');
  await openInApp(page, 'sample.pdf');
  const frame = page.getByTestId('pdf-view');
  await expect(frame).toBeVisible();
  expect(await frame.getAttribute('src')).toMatch(/^blob:chrome-extension:/);
  expect(consoleErrors).toEqual([]);
});

test('an unplayable video shows the codec error with Save a copy (§7.2, §9.4)', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'media');
  await openInApp(page, 'broken.mp4');
  await expect(page.getByTestId('codec-error')).toContainText(
    "isn't supported by Chrome on this machine",
  );
  await expect(page.getByTestId('save-copy')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test('unsupported types show an info panel; Open as text warns for binary (§7.1)', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'docs');
  await openInApp(page, 'unknown.xyz');
  const panel = page.getByTestId('unsupported-view');
  await expect(panel).toContainText('6 B');
  await expect(panel).toContainText('XYZ file');
  await page.getByTestId('open-as-text').click();
  await expect(page.getByTestId('binary-warning')).toBeVisible();
  await page.getByTestId('open-anyway').click();
  await expect(page.getByTestId('text-view')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test('text size limits: >5 MB read-only, >50 MB first 1 MB only (§7.2)', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  test.setTimeout(120_000);
  const page = await openApp(context, extensionId);
  await seed(page);
  const mb = 'x'.repeat(1024 * 1024 - 1) + '\n';
  await writeOpfs(page, 'docs/six.log', { repeat: mb, times: 6 });
  await writeOpfs(page, 'docs/huge.log', { repeat: mb, times: 51 });
  await go(page, 'docs');
  await page.keyboard.press('F5');
  await listed(page);
  await openInApp(page, 'six.log');
  await expect(page.getByTestId('readonly-notice')).toBeVisible();
  await closeViewer(page);
  await openInApp(page, 'huge.log');
  await expect(page.getByTestId('truncated-notice')).toContainText('first 1 MB');
  const len = await page.getByTestId('text-view').evaluate((el) => el.textContent?.length ?? 0);
  expect(len).toBe(1024 * 1024);
  expect(consoleErrors).toEqual([]);
});

test('Ctrl+Enter opens viewer.html in a new tab that survives reload and the app tab closing (§2.2, §7.1)', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  const rootId = await seed(page);
  await go(page, 'notes');
  await row(page, 'todo.txt').click();
  const newPage = context.waitForEvent('page');
  await page.keyboard.press('Control+Enter');
  const viewer = await newPage;
  await viewer.waitForLoadState();
  const url = new URL(viewer.url());
  expect(url.pathname).toBe('/viewer.html');
  expect(url.searchParams.get('root')).toBe(rootId);
  expect(url.searchParams.get('path')).toBe('notes/todo.txt');
  await expect(viewer.getByTestId('text-view')).toContainText('buy milk');
  await expect(viewer).toHaveTitle('todo.txt – TableTop');
  await page.close();
  await viewer.reload();
  await expect(viewer.getByTestId('text-view')).toContainText('call Bob');
  expect(consoleErrors).toEqual([]);
});

test('Shift+Enter opens a new window; middle-click and the context menu open new tabs (§7.1)', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'photos');
  await row(page, 'img2.webp').click();
  let next = context.waitForEvent('page');
  await page.keyboard.press('Shift+Enter');
  const win = await next;
  await expect(win.getByTestId('image-view')).toBeVisible();
  const winId = await win.evaluate(
    () => new Promise<number>((r) => chrome.windows.getCurrent((w) => r(w.id!))),
  );
  const appWinId = await page.evaluate(
    () => new Promise<number>((r) => chrome.windows.getCurrent((w) => r(w.id!))),
  );
  expect(winId).not.toBe(appWinId);

  next = context.waitForEvent('page');
  await row(page, 'img3.png').click({ button: 'middle' });
  const tab = await next;
  await expect(tab.getByTestId('lightbox-name')).toHaveText('img3.png');

  await row(page, 'img4.jpg').click({ button: 'right' });
  await expect(page.getByTestId('context-menu')).toBeVisible();
  next = context.waitForEvent('page');
  await page.getByRole('menuitem', { name: /Open in new tab/ }).click();
  const tab2 = await next;
  await expect(tab2.getByTestId('lightbox-name')).toHaveText('img4.jpg');
  await expect(page.getByTestId('context-menu')).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test('viewer.html explains a missing root', async ({ context, extensionId, consoleErrors }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/viewer.html?root=nope&path=a.txt`);
  await expect(page.getByRole('alert')).toContainText('no longer in TableTop');
  expect(consoleErrors).toEqual([]);
});
