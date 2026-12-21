import type { Page } from '@playwright/test';
import { test, expect } from './support/extension';
import { openApp, seed, row, go, listed, writeOpfs, readOpfs, typeInEditor } from './support/app';

async function openDoc(page: Page, name: string) {
  if ((await row(page, name).count()) === 0) await page.getByTestId('filter').fill(name);
  await row(page, name).dblclick();
  await expect(page.getByTestId('viewer-title')).toHaveText(name);
  await expect(page.getByTestId('document-view')).toBeVisible();
}
const md = (page: Page) => page.getByTestId('markdown-view');

test('MD-1/MD-9/MD-10: GFM rendering, sanitized, front matter hidden, readable styles', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'notes');
  await openDoc(page, 'readme.md');
  await expect(page.getByTestId('document-view')).toHaveAttribute('data-mode', 'read');
  await expect(md(page).locator('h1')).toHaveText('Demo notes');
  await expect(md(page).locator('s')).toHaveText('struck');
  await expect(md(page).locator('table td')).toHaveCount(2);
  const boxes = md(page).locator('input[type="checkbox"]');
  await expect(boxes).toHaveCount(2);
  await expect(boxes.first()).toBeChecked();
  await expect(boxes.first()).toBeDisabled();
  await expect(md(page).locator('pre code .hljs-keyword').first()).toHaveText('const');
  const ext = md(page).locator('a', { hasText: 'External' });
  await expect(ext).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(ext).toHaveAttribute('target', '_blank');
  // Sanitized: no script ran, no inline handler survived.
  expect(
    await page.evaluate(() => (window as unknown as { __xss?: number }).__xss),
  ).toBeUndefined();
  expect(await md(page).locator('script, [onerror]').count()).toBe(0);
  // MD-9: front matter hidden from the body, available collapsed.
  await expect(md(page).locator(':scope > div')).not.toContainText('title: Demo notes');
  const fm = page.getByTestId('frontmatter');
  await expect(fm).not.toHaveAttribute('open', '');
  await fm.locator('summary').click();
  await expect(fm).toContainText('title: Demo notes');
  // MD-10: ~80ch measure, theme-aware code blocks.
  const maxWidth = await md(page).evaluate((el) => getComputedStyle(el).maxWidth);
  expect(maxWidth).toMatch(/px$/);
  const light = await md(page)
    .locator('pre')
    .first()
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.emulateMedia({ colorScheme: 'dark' });
  const dark = await md(page)
    .locator('pre')
    .first()
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(dark).not.toBe(light);
  expect(consoleErrors).toEqual([]);
});

test('MD-3: relative images load through the provider; missing ones show a placeholder', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'notes');
  await openDoc(page, 'readme.md');
  const img = md(page).locator('img[alt="Diagram"]');
  await expect(img).toHaveAttribute('src', /^blob:chrome-extension:/);
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(200);
  await expect(
    md(page).getByTestId('broken-image').filter({ hasText: './img/missing.png' }),
  ).toContainText('not found');
  expect(consoleErrors).toEqual([]);
});

test('MD-4/MD-5: relative links, Ctrl+click, folder links, anchors, outline', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  const rootId = await seed(page);
  await go(page, 'notes');
  await openDoc(page, 'readme.md');
  // Outline (Read mode).
  const outline = page.getByTestId('md-outline');
  await expect(outline).toContainText('Links');
  await page.getByTestId('toggle-outline').click();
  await expect(outline).toHaveCount(0);
  await page.getByTestId('toggle-outline').click();
  await outline.getByRole('button', { name: 'Links' }).click();
  await expect(md(page).locator('h2', { hasText: 'Links' })).toBeInViewport();
  // Anchor link.
  await page.getByTestId('md-scroll').evaluate((el) => (el.scrollTop = 0));
  await md(page).locator('a', { hasText: 'Jump to links' }).click();
  await expect(md(page).locator('h2', { hasText: 'Links' })).toBeInViewport();
  // Same-viewer navigation to another .md, and back.
  await md(page).locator('a', { hasText: 'link to other' }).click();
  await expect(page.getByTestId('viewer-title')).toHaveText('other.md');
  await md(page).locator('a', { hasText: 'readme' }).click();
  await expect(page.getByTestId('viewer-title')).toHaveText('readme.md');
  // Ctrl+click opens a new tab (viewer.html) with the resolved path.
  const next = context.waitForEvent('page');
  await md(page)
    .locator('a', { hasText: 'Deep note' })
    .click({ modifiers: ['Control'] });
  const tab = await next;
  await expect(tab.getByTestId('viewer-title')).toHaveText('deep.md');
  expect(new URL(tab.url()).searchParams.get('path')).toBe('notes/sub/deep.md');
  await expect
    .poll(() =>
      tab
        .getByTestId('markdown-view')
        .locator('img')
        .evaluate((i: HTMLImageElement) => i.naturalWidth),
    )
    .toBe(200);
  await page.bringToFront();
  // A folder link navigates the explorer.
  await md(page).locator('a', { hasText: 'Photos folder' }).click();
  await expect(page.getByTestId('viewer-overlay')).toHaveCount(0);
  await expect(page.locator('.crumb[aria-current="location"]')).toHaveText('photos');
  expect(new URL(page.url()).hash).toBe(`#/${rootId}/photos`);
  expect(consoleErrors).toEqual([]);
});

test('MD-2: Ctrl+E cycles Read → Edit → Split; the mode is remembered', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'notes');
  await openDoc(page, 'other.md');
  const doc = page.getByTestId('document-view');
  await expect(doc).toHaveAttribute('data-mode', 'read');
  await page.keyboard.press('Control+e');
  await expect(doc).toHaveAttribute('data-mode', 'edit');
  await expect(page.locator('.cm-content')).toBeVisible();
  await page.keyboard.press('Control+e');
  await expect(doc).toHaveAttribute('data-mode', 'split');
  await expect(page.locator('.cm-content')).toBeVisible();
  await expect(md(page).locator('h1')).toHaveText('Other note');
  // Live preview (debounced).
  await typeInEditor(page, '\n\n## Added live');
  await expect(md(page).locator('h2', { hasText: 'Added live' })).toBeVisible();
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('doc-status')).toHaveText('Saved');
  // Remembered: reopen, and after a reload.
  await page.keyboard.press('Escape');
  await openDoc(page, 'other.md');
  await expect(page.getByTestId('document-view')).toHaveAttribute('data-mode', 'split');
  await page.reload();
  await listed(page);
  await openDoc(page, 'other.md');
  await expect(page.getByTestId('document-view')).toHaveAttribute('data-mode', 'split');
  expect(consoleErrors).toEqual([]);
});

test('MD-6: edit → dirty ● → Ctrl+S → reload shows the change; leave prompts Save/Discard/Cancel', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'notes');
  await openDoc(page, 'other.md');
  await page.getByTestId('mode-edit').click();
  await typeInEditor(page, '\nEdited line.');
  await expect(page.getByTestId('dirty-indicator')).toBeVisible();
  await expect(page.getByTestId('viewer-title')).toContainText('●');
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('dirty-indicator')).toHaveCount(0);
  expect(await readOpfs(page, 'notes/other.md')).toContain('Edited line.');
  await page.reload();
  await listed(page);
  await openDoc(page, 'other.md');
  await page.getByTestId('mode-read').click();
  await expect(md(page)).toContainText('Edited line.');

  // Leaving with unsaved changes: Cancel keeps it open; Discard closes without saving.
  await page.getByTestId('mode-edit').click();
  await typeInEditor(page, '\nNot saved.');
  await page.keyboard.press('Escape');
  const dlg = page.getByTestId('unsaved-dialog');
  await expect(dlg).toBeVisible();
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('viewer-overlay')).toBeVisible();
  await page.getByTestId('viewer-close').click();
  await dlg.getByRole('button', { name: 'Discard' }).click();
  await expect(page.getByTestId('viewer-overlay')).toHaveCount(0);
  expect(await readOpfs(page, 'notes/other.md')).not.toContain('Not saved.');
  // Save from the prompt.
  await openDoc(page, 'other.md');
  await page.getByTestId('mode-edit').click();
  await typeInEditor(page, '\nSaved from prompt.');
  await page.keyboard.press('Escape');
  await page.getByTestId('unsaved-dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('viewer-overlay')).toHaveCount(0);
  expect(await readOpfs(page, 'notes/other.md')).toContain('Saved from prompt.');
  expect(consoleErrors).toEqual([]);
});

test('MD-6: beforeunload guards a dirty viewer.html tab', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  const rootId = await seed(page);
  const viewer = await context.newPage();
  await viewer.goto(
    `chrome-extension://${extensionId}/viewer.html?root=${rootId}&path=notes%2Ftodo.txt`,
  );
  await viewer.getByTestId('mode-edit').click();
  await typeInEditor(viewer, '\nunsaved');
  await expect(viewer).toHaveTitle(/^● todo\.txt/);
  const dialog = new Promise<string>((resolve) =>
    viewer.once('dialog', (d) => {
      resolve(d.type());
      void d.dismiss();
    }),
  );
  await viewer.close({ runBeforeUnload: true });
  expect(await dialog).toBe('beforeunload');
  expect(consoleErrors).toEqual([]);
});

test('MD-7: saving after an outside change asks Overwrite / Reload / Cancel', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'notes');
  await openDoc(page, 'todo.txt');
  await page.getByTestId('mode-edit').click();
  await typeInEditor(page, '\nmine');
  await page.waitForTimeout(20);
  await writeOpfs(page, 'notes/todo.txt', 'theirs\n');
  await page.keyboard.press('Control+s');
  const dlg = page.getByTestId('external-change-dialog');
  await expect(dlg).toContainText('Changed on disk');
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  expect(await readOpfs(page, 'notes/todo.txt')).toBe('theirs\n');
  await page.keyboard.press('Control+s');
  await dlg.getByRole('button', { name: 'Reload' }).click();
  await expect(page.locator('.cm-content')).toHaveText('theirs');
  await typeInEditor(page, ' + mine');
  await page.waitForTimeout(20);
  await writeOpfs(page, 'notes/todo.txt', 'theirs again\n');
  await page.keyboard.press('Control+s');
  await dlg.getByRole('button', { name: 'Overwrite' }).click();
  await expect
    .poll(() => readOpfs(page, 'notes/todo.txt').catch(() => null))
    .toBe('theirs\n + mine');
  expect(consoleErrors).toEqual([]);
});

test('MD-8: split mode keeps the preview roughly in step with the editor scroll', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  const long = Array.from(
    { length: 120 },
    (_, i) => `## Section ${i}\n\nParagraph ${i} text.\n`,
  ).join('\n');
  await writeOpfs(page, 'notes/long.md', long);
  await go(page, 'notes');
  await page.keyboard.press('F5');
  await listed(page);
  await openDoc(page, 'long.md');
  await page.getByTestId('mode-split').click();
  await expect(md(page).locator('h2').first()).toBeVisible();
  const scroller = page.locator('.cm-scroller');
  await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight / 2));
  await expect
    .poll(() => page.getByTestId('md-scroll').evaluate((el) => el.scrollTop))
    .toBeGreaterThan(500);
  // The heading at the top of the preview is near the editor's top line.
  const editorTop = await page.evaluate(() => {
    const s = document.querySelector('.cm-scroller')!;
    const lines = [...document.querySelectorAll('.cm-line')];
    const top = s.getBoundingClientRect().top;
    const first = lines.find(
      (l) => l.getBoundingClientRect().bottom > top && /\d/.test(l.textContent ?? ''),
    );
    return first?.textContent ?? '';
  });
  const n = Number(/(\d+)/.exec(editorTop)?.[1] ?? NaN);
  const previewTop = await page.getByTestId('md-scroll').evaluate((el) => {
    const top = el.getBoundingClientRect().top;
    const h = [...el.querySelectorAll('h2')].find((x) => x.getBoundingClientRect().bottom > top);
    return h?.textContent ?? '';
  });
  const m = Number(/(\d+)/.exec(previewTop)?.[1] ?? NaN);
  expect(Math.abs(m - n)).toBeLessThanOrEqual(2);
  expect(consoleErrors).toEqual([]);
});

test('F-2: Ctrl+Alt+N creates Untitled.md (de-duplicated), renames inline, then opens it in the editor; .txt via the dialog', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'notes');
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Control+Alt+n');
  const dlg = page.getByTestId('new-file-dialog');
  await expect(dlg).toBeVisible();
  await page.keyboard.press('Enter'); // default: Markdown
  // Inline rename first (M5): the name is "Untitled.md" with only "Untitled" selected; Enter keeps it.
  const input = page.getByTestId('rename-input');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('Untitled.md');
  expect(
    await input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd]),
  ).toEqual([0, 8]);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('viewer-title')).toHaveText('Untitled.md');
  await expect(page.getByTestId('document-view')).toHaveAttribute('data-mode', 'edit');
  await expect(page.locator('.cm-content')).toBeFocused();
  await page.keyboard.type('# New note');
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('dirty-indicator')).toHaveCount(0);
  await page.keyboard.press('Escape');
  expect(await readOpfs(page, 'notes/Untitled.md')).toBe('# New note');
  // De-duplicated, and typing replaces the selected stem.
  await page.getByTestId('new-file').click();
  await expect(dlg).toBeVisible();
  await dlg.getByRole('button', { name: 'Markdown (.md)' }).click();
  await expect(input).toHaveValue('Untitled (2).md');
  await page.keyboard.type('Second note');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('viewer-title')).toHaveText('Second note.md');
  await page.keyboard.press('Escape');
  await page.getByTestId('new-file').click();
  await dlg.getByRole('button', { name: 'Text (.txt)' }).click();
  await expect(input).toHaveValue('Untitled.txt');
  await page.keyboard.press('Escape'); // keeps the name
  await expect(page.getByTestId('viewer-title')).toHaveText('Untitled.txt');
  await page.keyboard.press('Escape');
  await expect(row(page, 'Untitled.txt')).toHaveAttribute('aria-selected', 'true');
  await expect(row(page, 'Second note.md')).toHaveCount(1);
  expect(consoleErrors).toEqual([]);
});

test('plain text: same editor, Ctrl+S save, no preview', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'notes');
  await openDoc(page, 'todo.txt');
  await expect(page.getByTestId('mode-split')).toHaveCount(0);
  await page.keyboard.press('Control+e');
  await typeInEditor(page, 'call Alice\n');
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('doc-status')).toHaveText('Saved');
  expect(await readOpfs(page, 'notes/todo.txt')).toBe('buy milk\ncall Bob\ncall Alice\n');
  expect(consoleErrors).toEqual([]);
});
