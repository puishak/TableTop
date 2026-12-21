// M7: accessibility pass (§9.3): keyboard-only use, accessible names, roles, focus rings, reduced motion.
import { test, expect } from './support/extension';
import { openApp, seed, listed } from './support/app';

test('§9.3: the main flows work with the keyboard only', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  const list = page.getByTestId('file-list');
  const active = () => page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
  const focusedName = () =>
    page.evaluate(() => {
      const l = document.querySelector('[data-testid="file-list"]')!;
      const id = l.getAttribute('aria-activedescendant');
      return id ? document.getElementById(id)?.querySelector('.name')?.textContent : null;
    });
  // Tab reaches the list.
  await page.locator('body').focus();
  for (let i = 0; i < 40 && (await active()) !== 'file-list'; i++) await page.keyboard.press('Tab');
  await expect(list).toBeFocused();
  // Root: big, docs, media, notes, photos, README.md.
  await page.keyboard.press('Home');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await expect.poll(focusedName).toBe('notes');
  await page.keyboard.press('Enter');
  await expect(page.locator('.crumb[aria-current="location"]')).toHaveText('notes');
  await listed(page);
  // notes: img, sub, other.md, readme.md, todo.txt → open readme.md, edit, close.
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowUp');
  await expect.poll(focusedName).toBe('readme.md');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('markdown-view')).toBeVisible();
  await page.keyboard.press('Control+e');
  await expect(page.locator('.cm-content')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('viewer-overlay')).toHaveCount(0);
  await expect(list).toBeFocused();
  // Context menu by keyboard.
  await page.keyboard.press('Shift+F10');
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(list).toBeFocused();
  // Rename by keyboard, cancel.
  await page.keyboard.press('F2');
  await expect(page.getByTestId('rename-input')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(list).toBeFocused();
  // Up, into photos, open the lightbox, step, close: focus returns to the item.
  await page.keyboard.press('Backspace');
  await expect(page.locator('.crumb[aria-current="location"]')).toHaveCount(0);
  await listed(page);
  await page.keyboard.press('Home');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
  await expect.poll(focusedName).toBe('photos');
  await page.keyboard.press('Enter');
  await listed(page);
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown'); // past the 2024 folder
  await page.keyboard.press('Enter');
  const lb = page.getByTestId('lightbox');
  await expect(lb).toBeVisible();
  await page.keyboard.press('ArrowRight');
  const name = (await page.getByTestId('lightbox-name').textContent())!.trim();
  await page.keyboard.press('Escape');
  await expect(lb).toHaveCount(0);
  await expect(list).toBeFocused();
  await expect.poll(focusedName).toBe(name);
  // Dialogs trap focus: help overlay, Tab stays inside, Esc returns.
  await page.keyboard.press('?');
  const help = page.getByTestId('help-overlay');
  await expect(help).toBeVisible();
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    expect(await help.evaluate((h) => h.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(list).toBeFocused();
  expect(consoleErrors).toEqual([]);
});

test('§9.3: every control has an accessible name; landmark and widget roles are in place', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await page.getByTestId('toggle-preview').click();
  const unnamed = await page.evaluate(() => {
    const nameOf = (el: Element): string => {
      const aria = el.getAttribute('aria-label');
      if (aria) return aria;
      const by = el.getAttribute('aria-labelledby');
      if (by)
        return by
          .split(' ')
          .map((id) => document.getElementById(id)?.textContent ?? '')
          .join(' ');
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement)
        return (
          [...(el.labels ?? [])].map((l) => l.textContent).join(' ') ||
          (el as HTMLInputElement).placeholder ||
          el.title
        );
      return (el.textContent ?? '').trim() || el.getAttribute('title') || '';
    };
    return [
      ...document.querySelectorAll('button, input, select, textarea, [role="button"], a[href]'),
    ]
      .filter((el) => !nameOf(el).trim())
      .map((el) => el.outerHTML.slice(0, 120));
  });
  expect(unnamed).toEqual([]);
  await expect(page.getByRole('tree', { name: 'Roots' })).toBeVisible();
  await expect(page.getByRole('grid', { name: 'Files' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Preview' })).toBeVisible();
  // Focus ring on the list when focused from the keyboard.
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('ArrowDown');
  const ring = await page.getByTestId('file-list').evaluate((el) => getComputedStyle(el).boxShadow);
  expect(ring).not.toBe('none');
  expect(consoleErrors).toEqual([]);
});

test('§9.3: prefers-reduced-motion turns animations off', async ({ context, extensionId }) => {
  const page = await openApp(context, extensionId);
  const anim = () =>
    page.evaluate(() => {
      const el = document.createElement('span');
      el.className = 'spinning';
      document.body.append(el);
      const name = getComputedStyle(el).animationName;
      el.remove();
      return name;
    });
  expect(await anim()).toBe('spin');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await anim()).toBe('none');
});
