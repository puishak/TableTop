import { test, expect } from './support/extension';
import { openApp, seed, rowNames, row, openFolder, listed } from './support/app';

test('demo root lists folders first with natural sort; navigate and breadcrumb (B-4, B-8)', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await expect(page.locator('[data-testid="roots"] [role="treeitem"]')).toHaveCount(1);
  const names = await rowNames(page);
  expect(names.slice(0, 6)).toEqual(['docs', 'empty', 'media', 'notes', 'photos', 'README.md']);
  expect(names).not.toContain('.hidden-config');

  await openFolder(page, 'photos');
  const photos = await rowNames(page);
  expect(photos[0]).toBe('2024');
  const imgs = photos.filter((n) => n.startsWith('img'));
  expect(imgs.slice(0, 4)).toEqual(['img1.jpg', 'img2.webp', 'img3.png', 'img4.jpg']);
  expect(imgs.indexOf('img10.jpg')).toBeGreaterThan(imgs.indexOf('img9.png'));

  await openFolder(page, '2024');
  await openFolder(page, 'trip');
  await expect(page.locator('.crumb')).toHaveText(['Demo (OPFS)', 'photos', '2024', 'trip']);
  await page.locator('.crumb', { hasText: 'photos' }).click();
  await expect(page.locator('.crumb[aria-current="location"]')).toHaveText('photos');

  // Up (Alt+↑ and Backspace)
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Alt+ArrowUp');
  await expect(page.locator('.crumb')).toHaveCount(1);

  // Back / forward (toolbar and Alt+←/→)
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.crumb[aria-current="location"]')).toHaveText('photos');
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(page.locator('.crumb[aria-current="location"]')).toHaveText('trip');
  await page.keyboard.press('Alt+ArrowRight');
  await expect(page.locator('.crumb[aria-current="location"]')).toHaveText('photos');
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Backspace');
  await expect(page.locator('.crumb')).toHaveCount(1);
  expect(consoleErrors).toEqual([]);
});

test('editable breadcrumb path (spec §4)', async ({ context, extensionId, consoleErrors }) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await page.keyboard.press('Control+l');
  const input = page.getByTestId('path-input');
  await input.fill('photos/2024/trip');
  await input.press('Enter');
  await expect(page.locator('.crumb')).toHaveText(['Demo (OPFS)', 'photos', '2024', 'trip']);
  await page.getByRole('button', { name: 'Edit path' }).click();
  await page.getByTestId('path-input').fill('nope');
  await page.getByTestId('path-input').press('Enter');
  await expect(page.getByRole('alert')).toContainText('No folder "nope"');
  expect(consoleErrors).toEqual([]);
});

test('sort by column, reverse, and remembered for the session (B-5)', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await openFolder(page, 'docs');
  expect(await rowNames(page)).toEqual([
    'data.json',
    'page.html',
    'sample.pdf',
    'script.ts',
    'unknown.xyz',
  ]);
  await page.getByTestId('sort-name').click();
  expect(await rowNames(page)).toEqual([
    'unknown.xyz',
    'script.ts',
    'sample.pdf',
    'page.html',
    'data.json',
  ]);
  await expect(page.locator('[role="columnheader"].col-name')).toHaveAttribute(
    'aria-sort',
    'descending',
  );
  await page.getByTestId('sort-size').click();
  const bySize = await rowNames(page);
  expect(bySize[0]).toBe('unknown.xyz'); // 6 bytes, the smallest
  await page.getByTestId('sort-type').click();
  expect(await rowNames(page)).toEqual([
    'page.html',
    'data.json',
    'sample.pdf',
    'script.ts',
    'unknown.xyz',
  ]);
  // Folders stay first when reversed.
  await page.locator('.crumb').first().click();
  await page.getByTestId('sort-type').click();
  expect((await rowNames(page))[0]).toBe('photos');
  // Persisted for the session: survives a reload.
  await page.reload();
  await expect(page.locator('[role="columnheader"].col-type')).toHaveAttribute(
    'aria-sort',
    'descending',
  );
  expect(consoleErrors).toEqual([]);
});

test('filter by name, Esc clears (B-6); typing in the list filters', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await openFolder(page, 'photos');
  await page.getByTestId('filter').fill('IMG1');
  const names = await rowNames(page);
  expect(names).toEqual([
    'img1.jpg',
    'img10.jpg',
    'img11.webp',
    'img12.png',
    'img13.jpg',
    'img14.webp',
    'img15.png',
    'img16.jpg',
    'img17.webp',
    'img18.png',
    'img19.jpg',
  ]);
  await expect(page.getByTestId('item-count')).toHaveText('11 items');
  await page.getByTestId('filter').press('Escape');
  await expect(page.getByTestId('filter')).toHaveValue('');
  await expect(page.getByTestId('file-list')).toBeFocused();
  await page.keyboard.type('vec');
  await expect(page.getByTestId('filter')).toHaveValue('vec');
  expect(await rowNames(page)).toEqual(['vector.svg']);
  expect(consoleErrors).toEqual([]);
});

test('hidden files toggle with Ctrl+H (B-7)', async ({ context, extensionId, consoleErrors }) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  expect(await rowNames(page)).not.toContain('.hidden-config');
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Control+h');
  await expect(row(page, '.hidden-config')).toHaveCount(1);
  // The setting persists.
  await page.reload();
  await expect(row(page, '.hidden-config')).toHaveCount(1);
  await page.keyboard.press('Control+h');
  await expect(row(page, '.hidden-config')).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test('selection: click, Ctrl, Shift, Ctrl+A, arrows, Space, Enter (B-8, B-9)', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await openFolder(page, 'docs');
  const sel = () =>
    page.locator('.rows [role="row"][aria-selected="true"] .name').allTextContents();
  await row(page, 'data.json').click();
  expect(await sel()).toEqual(['data.json']);
  await row(page, 'sample.pdf').click({ modifiers: ['Control'] });
  expect(await sel()).toEqual(['data.json', 'sample.pdf']);
  await row(page, 'unknown.xyz').click({ modifiers: ['Shift'] });
  expect(await sel()).toEqual(['sample.pdf', 'script.ts', 'unknown.xyz']);
  await expect(page.getByTestId('selection-info')).toContainText('3 selected');
  await page.keyboard.press('Control+a');
  expect(await sel()).toHaveLength(5);
  await page.keyboard.press('Home');
  expect(await sel()).toEqual(['data.json']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  expect(await sel()).toEqual(['page.html', 'sample.pdf']);
  await page.keyboard.press('Control+ArrowDown');
  await page.keyboard.press(' ');
  expect(await sel()).toEqual(['page.html', 'sample.pdf', 'script.ts']);
  // Enter on a folder opens it.
  await page.locator('.crumb').first().click();
  await expect(page.locator('.crumb')).toHaveCount(1);
  await listed(page);
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect(page.locator('.crumb[aria-current="location"]')).toHaveText('docs');
  expect(consoleErrors).toEqual([]);
});

test('URL state: hash reflects the folder, reload returns, browser back works (B-13)', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  const rootId = await seed(page);
  await openFolder(page, 'photos');
  await openFolder(page, '2024');
  expect(new URL(page.url()).hash).toBe(`#/${rootId}/photos/2024`);
  await page.reload();
  await expect(page.locator('.crumb')).toHaveText(['Demo (OPFS)', 'photos', '2024']);
  await page.goBack();
  await expect(page.locator('.crumb[aria-current="location"]')).toHaveText('photos');
  await page.goForward();
  await expect(page.locator('.crumb[aria-current="location"]')).toHaveText('2024');
  // A fresh tab with a deep link opens there directly.
  const page2 = await context.newPage();
  await page2.goto(`chrome-extension://${extensionId}/app.html#/${rootId}/notes/sub`);
  await expect(page2.locator('.crumb')).toHaveText(['Demo (OPFS)', 'notes', 'sub']);
  expect(consoleErrors).toEqual([]);
});

test('roots persist; remove root never touches disk; lock and Reconnect (B-1, B-2, B-3)', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  const rootId = await seed(page);
  await page.reload();
  await expect(page.locator(`[data-root-id="${rootId}"]`)).toBeVisible();

  // B-2: simulate a restart that lost the permission.
  await page.evaluate((id) => window.__tabletop!.lockRoot(id), rootId);
  await expect(page.getByTestId('needs-permission')).toBeVisible();
  await expect(page.locator(`[data-root-id="${rootId}"]`)).toHaveClass(/locked/);
  await page.getByTestId('reconnect').click();
  await expect(page.getByTestId('file-list')).toBeVisible();
  await expect(row(page, 'photos')).toHaveCount(1);

  // B-3: remove from the sidebar; the files stay in OPFS.
  await page.locator(`[data-root-id="${rootId}"]`).hover();
  await page.getByRole('button', { name: 'Remove Demo (OPFS)' }).click();
  await expect(page.getByTestId('no-roots')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('no-roots')).toBeVisible();
  const stillThere = await page.evaluate(async () => {
    const top = await navigator.storage.getDirectory();
    const demo = await top.getDirectoryHandle('demo');
    await demo.getDirectoryHandle('photos');
    return true;
  });
  expect(stillThere).toBe(true);
  expect(consoleErrors).toEqual([]);
});

test('10k-entry folder lists fully and scrolls (B-12)', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  test.setTimeout(180_000);
  const page = await openApp(context, extensionId);
  await seed(page, { large: true });
  // The 10k listing has its own 30 s allowance (the §9 timing budgets are measured in M7).
  await openFolder(page, 'big', 30_000);
  await expect(page.getByTestId('item-count')).toHaveText('10000 items', { timeout: 30_000 });
  // Only a window of rows is in the DOM.
  expect(await page.locator('.rows [role="row"]').count()).toBeLessThan(120);
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('End');
  await expect(row(page, 'file-10000.txt')).toBeVisible();
  await page.keyboard.press('Home');
  await expect(row(page, 'file-00001.txt')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});
