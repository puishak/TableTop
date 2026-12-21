// M6: grid view + thumbnails (B-10), favorites (B-11), properties (B-14), filmstrip (M-8), preview pane,
// settings panel, help overlay, theme.
import type { Page } from '@playwright/test';
import { test, expect } from './support/extension';
import { openApp, seed, row, go, listed, openFolder } from './support/app';

const tile = (page: Page, name: string) =>
  page.locator(`.rows [role="gridcell"]`, {
    has: page.locator('.name', {
      hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`),
    }),
  });

test('B-10: grid view with lazy thumbnails (images and video frames), keyboard, persists', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await openFolder(page, 'photos');
  await page.getByTestId('view-toggle').click();
  const list = page.getByTestId('file-list');
  await expect(list).toHaveAttribute('data-view', 'grid');
  await expect(tile(page, 'img1.jpg').locator('img[data-thumb]')).toBeVisible();
  await expect(tile(page, 'img2.webp').locator('img[data-thumb]')).toBeVisible();
  await page.getByTestId('filter').fill('vector'); // far down the list: outside the rendered window
  await expect(tile(page, 'vector.svg').locator('img[data-thumb]')).toBeVisible();
  await page.getByTestId('filter').fill('clip');
  await expect(tile(page, 'img25-clip.webm').locator('img[data-thumb]')).toBeVisible({
    timeout: 15000,
  });
  await page.getByTestId('filter').fill('');
  await listed(page);
  // Thumbnails are real downscaled images.
  const w = await tile(page, 'img1.jpg')
    .locator('img')
    .evaluate((i: HTMLImageElement) => i.naturalWidth);
  expect(w).toBeGreaterThan(0);
  expect(w).toBeLessThanOrEqual(160);
  // Only a window of tiles is in the DOM (50+ items).
  const tiles = await page.locator('.rows [role="gridcell"]').count();
  expect(tiles).toBeGreaterThan(4);
  // Keyboard: → moves one, ↓ moves one line.
  await list.focus();
  await page.keyboard.press('Home');
  await expect(list).toHaveAttribute('aria-activedescendant', 'tile-0');
  await page.keyboard.press('ArrowRight');
  await expect(list).toHaveAttribute('aria-activedescendant', 'tile-1');
  const cols = await page.locator('.grid-line').first().locator('[role="gridcell"]').count();
  await page.keyboard.press('ArrowDown');
  await expect(list).toHaveAttribute('aria-activedescendant', `tile-${1 + cols}`);
  // Clicking selects; double-clicking a folder opens it.
  await tile(page, '2024').dblclick();
  await expect(page.locator('.crumb[aria-current="location"]')).toHaveText('2024');
  // The view persists across a reload; Alt+G switches back.
  await page.reload();
  await expect(page.getByTestId('file-list')).toHaveAttribute('data-view', 'grid');
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Alt+g');
  await expect(page.getByTestId('file-list')).toHaveAttribute('data-view', 'list');
  expect(consoleErrors).toEqual([]);
});

test('B-11: pin and unpin folders; favorites persist and navigate', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'notes/sub');
  const pin = page.getByTestId('pin-folder');
  await expect(pin).toHaveAttribute('aria-pressed', 'false');
  await pin.click();
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await go(page, 'docs');
  await pin.click();
  const favs = page.getByTestId('favorite');
  await expect(favs).toHaveText(['★ sub', '★ docs']);
  await go(page, 'photos');
  await favs.first().click();
  await expect(page.locator('.crumb[aria-current="location"]')).toHaveText('sub');
  await listed(page);
  await expect(row(page, 'deep.md')).toHaveCount(1);
  await page.reload();
  await expect(favs).toHaveCount(2);
  await page.getByRole('button', { name: 'Unpin docs' }).click();
  await expect(favs).toHaveText(['★ sub']);
  await expect(pin).toHaveAttribute('aria-pressed', 'true'); // we're in sub
  await pin.click();
  await expect(page.getByTestId('favorites')).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test('B-14: properties via Alt+Enter and the menu; folder size on demand, cancellable', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  test.setTimeout(180_000);
  const page = await openApp(context, extensionId);
  await seed(page, { large: true });
  await row(page, 'README.md').click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Properties/ }).click();
  const dlg = page.getByTestId('properties');
  await expect(dlg.getByTestId('prop-name')).toHaveText('README.md');
  await expect(dlg.getByTestId('prop-size')).toContainText('bytes');
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
  await expect(page.getByTestId('file-list')).toBeFocused();
  // Folder: Alt+Enter, Calculate → totals.
  await row(page, 'notes').click();
  await page.keyboard.press('Alt+Enter');
  await expect(dlg.getByTestId('prop-path')).toContainText('notes');
  await dlg.getByTestId('calc-size').click();
  await expect(dlg.getByTestId('prop-size')).toContainText(/5 files, 2 folders/);
  await page.keyboard.press('Escape');
  // 10k files: cancel mid-way.
  await row(page, 'big').click();
  await page.keyboard.press('Alt+Enter');
  await dlg.getByTestId('calc-size').click();
  await dlg.getByTestId('cancel-size').click();
  await expect(dlg.getByTestId('prop-size')).toContainText('(cancelled)');
  expect(consoleErrors).toEqual([]);
});

test('M-8: filmstrip (T) with lazy thumbnails; click jumps; setting persists', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'photos');
  await row(page, 'img1.jpg').dblclick();
  const lb = page.getByTestId('lightbox');
  await expect(lb).toBeVisible();
  await expect(page.getByTestId('filmstrip')).toHaveCount(0);
  await page.keyboard.press('t');
  const strip = page.getByTestId('filmstrip');
  await expect(strip).toBeVisible();
  const items = strip.getByTestId('film-item');
  expect(await items.count()).toBeGreaterThan(5);
  await expect(strip.locator('[aria-current="true"]')).toHaveAttribute('aria-label', /^img1\.jpg/);
  await expect(items.nth(2).locator('img[data-thumb]')).toBeVisible();
  await items.nth(3).click();
  await expect(page.getByTestId('lightbox-counter')).toHaveText(/^4 \//);
  await expect(strip.locator('[aria-current="true"]')).toHaveAttribute('aria-label', /\(4 of/);
  await page.keyboard.press('ArrowRight');
  await expect(strip.locator('[aria-current="true"]')).toHaveAttribute('aria-label', /\(5 of/);
  await page.keyboard.press('Escape');
  await row(page, 'img2.webp').dblclick();
  await expect(page.getByTestId('filmstrip')).toBeVisible(); // remembered
  await page.keyboard.press('t');
  await expect(page.getByTestId('filmstrip')).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test('preview pane (Alt+P): image, Markdown, text, several selected', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'notes');
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Alt+p');
  const pane = page.getByTestId('preview-pane');
  await expect(pane).toBeVisible();
  await row(page, 'readme.md').click();
  await expect(pane.getByTestId('preview-name')).toHaveText('readme.md');
  await expect(pane.getByTestId('preview-markdown').locator('h1')).toHaveCount(1);
  await expect(pane.locator('script')).toHaveCount(0);
  await row(page, 'todo.txt').click();
  await expect(pane.getByTestId('preview-text')).not.toBeEmpty();
  await openFolder(page, 'img');
  await row(page, 'diagram.png').click();
  await expect(pane.locator('img[data-thumb]')).toBeVisible();
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Control+a');
  await go(page, 'notes');
  await row(page, 'readme.md').click();
  await row(page, 'todo.txt').click({ modifiers: ['Control'] });
  await expect(pane.getByTestId('preview-multi')).toContainText('2 items selected');
  await page.getByTestId('toggle-preview').click();
  await expect(pane).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test('settings panel, help overlay (?), theme toggle', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  const html = page.locator('html');
  // Help.
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('?');
  const help = page.getByTestId('help-overlay');
  await expect(help).toBeVisible();
  for (const k of ['Ctrl+Alt+N', 'Alt+N', 'Shift+Delete', 'Filmstrip', 'Ctrl+E', 'Alt+Enter'])
    await expect(help).toContainText(k);
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await expect(page.getByTestId('filter')).toHaveValue(''); // "?" did not go to the filter
  // Theme toggle cycles system → light → dark and persists.
  const theme = page.getByTestId('theme-toggle');
  await theme.click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await theme.click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  // Settings panel.
  await page.getByTestId('open-settings').click();
  const panel = page.getByTestId('settings-panel');
  await expect(panel).toBeVisible();
  await panel.getByTestId('setting-theme').selectOption('system');
  await expect(html).not.toHaveAttribute('data-theme', /.+/);
  await panel.getByTestId('setting-showHidden').check();
  await panel.getByTestId('setting-view').selectOption('grid');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId('file-list')).toHaveAttribute('data-view', 'grid');
  await expect(
    page.locator('.rows [role="gridcell"] .name', { hasText: '.hidden-config' }),
  ).toHaveCount(1);
  await expect(page.getByTestId('open-settings')).toBeFocused();
  expect(consoleErrors).toEqual([]);
});
