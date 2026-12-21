// M5: file operations (F-1, F-3…F-14) and the deferred M-9 Delete/F2 in the lightbox.
import type { Page } from '@playwright/test';
import { test, expect } from './support/extension';
import {
  openApp,
  seed,
  row,
  rowNames,
  go,
  listed,
  openFolder,
  writeOpfs,
  readOpfs,
  listOpfs,
  selectRows,
} from './support/app';

const toast = (page: Page, text: string | RegExp) =>
  page.getByTestId('toast').filter({ hasText: text });

async function idle(page: Page) {
  await expect(page.getByTestId('op-status')).toHaveCount(0);
  await listed(page);
}

test('F-1: Alt+N creates "New folder" in inline rename; de-duplicated', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'docs');
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Alt+n');
  const input = page.getByTestId('rename-input');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('New folder');
  expect(
    await input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd]),
  ).toEqual([0, 10]);
  await page.keyboard.type('Reports');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Reports')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('file-list')).toBeFocused();
  await page.keyboard.press('Alt+n');
  await expect(input).toBeFocused();
  await page.keyboard.press('Escape'); // keeps "New folder"
  await expect(row(page, 'New folder')).toHaveCount(1);
  await page.getByTestId('new-folder').click();
  await expect(input).toHaveValue('New folder (2)');
  await page.keyboard.press('Enter');
  expect(await listOpfs(page, 'docs')).toEqual(
    expect.arrayContaining(['Reports', 'New folder', 'New folder (2)']),
  );
  expect(consoleErrors).toEqual([]);
});

test('F-3: F2 / slow double-click rename; extension not preselected; invalid names and collisions rejected inline', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'docs');
  await row(page, 'data.json').click();
  await page.keyboard.press('F2');
  const input = page.getByTestId('rename-input');
  const error = page.getByTestId('rename-error');
  await expect(input).toBeFocused();
  expect(
    await input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd]),
  ).toEqual([0, 4]);
  for (const bad of ['a:b.json', 'CON.json', 'trailing.', '', 'SCRIPT.ts']) {
    await input.fill(bad);
    await page.keyboard.press('Enter');
    await expect(error).toBeVisible();
    await expect(input).toBeVisible();
  }
  await expect(error).toContainText('already');
  await page.keyboard.press('Escape');
  await expect(row(page, 'data.json')).toHaveCount(1);
  await page.keyboard.press('F2');
  await input.fill('info.json');
  await page.keyboard.press('Enter');
  await expect(row(page, 'info.json')).toHaveAttribute('aria-selected', 'true');
  expect(await readOpfs(page, 'docs/info.json')).toContain('{');
  expect(await listOpfs(page, 'docs')).not.toContain('data.json');
  // Case-only rename works.
  await page.keyboard.press('F2');
  await input.fill('Info.json');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Info.json')).toHaveCount(1);
  // Slow double-click on the selected item's name.
  await row(page, 'script.ts').click();
  await page.waitForTimeout(700);
  await row(page, 'script.ts').locator('.name').click();
  await expect(input).toBeVisible();
  await expect(input).toHaveValue('script.ts');
  await page.keyboard.press('Escape');
  // A real double-click opens instead of renaming.
  await row(page, 'page.html').click();
  await page.waitForTimeout(700);
  await row(page, 'page.html').locator('.name').dblclick();
  await expect(page.getByTestId('viewer-overlay')).toBeVisible();
  await page.waitForTimeout(800);
  await expect(input).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test('F-4/F-7: copy/paste with the conflict dialog (Keep both, Apply to all), cut dims and moves, folder Replace merges', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'notes');
  await selectRows(page, 'todo.txt', 'other.md');
  await page.keyboard.press('Control+c');
  await go(page, 'docs');
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Control+v');
  await expect(toast(page, 'Copied 2 items.')).toBeVisible();
  await idle(page);
  await expect(row(page, 'todo.txt')).toHaveCount(1);
  // Again: clash → dialog; Apply to all + Keep both handles both files.
  await page.keyboard.press('Control+v');
  const dlg = page.getByTestId('conflict-dialog');
  await expect(dlg).toContainText('already exists');
  await dlg.getByLabel('Apply to all').check();
  await dlg.getByRole('button', { name: 'Keep both' }).click();
  await idle(page);
  await expect(dlg).toHaveCount(0);
  expect(await listOpfs(page, 'docs')).toEqual(
    expect.arrayContaining(['todo.txt', 'todo (2).txt', 'other.md', 'other (2).md']),
  );
  // Replace overwrites a file.
  await writeOpfs(page, 'docs/todo.txt', 'changed');
  await page.keyboard.press('Control+v');
  await dlg.getByLabel('Apply to all').check();
  await dlg.getByRole('button', { name: 'Replace' }).click();
  await idle(page);
  expect(await readOpfs(page, 'docs/todo.txt')).toBe(await readOpfs(page, 'notes/todo.txt'));
  // Cut: dimmed until pasted, then moved.
  await row(page, 'todo (2).txt').click();
  await page.keyboard.press('Control+x');
  await expect(row(page, 'todo (2).txt')).toHaveAttribute('data-cut', 'true');
  await go(page, 'notes/sub');
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Control+v');
  await expect(toast(page, 'Moved “todo (2).txt”.')).toBeVisible();
  await idle(page);
  await expect(row(page, 'todo (2).txt')).toHaveCount(1);
  expect(await listOpfs(page, 'docs')).not.toContain('todo (2).txt');
  // Folder on folder: Replace = merge (existing files the source doesn't have survive).
  await go(page, 'notes');
  await row(page, 'sub').click();
  await page.keyboard.press('Control+c');
  await go(page, 'docs');
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Control+v');
  await idle(page);
  await writeOpfs(page, 'docs/sub/deep.md', 'mine');
  await writeOpfs(page, 'docs/sub/extra.txt', 'keep me');
  await page.keyboard.press('Control+v');
  await expect(dlg).toContainText('Folder already exists');
  await dlg.getByRole('button', { name: 'Merge' }).click();
  // Then one dialog per clashing file inside (in listing order): Replace deep.md, Skip the other.
  const answered: string[] = [];
  for (let k = 0; k < 2; k++) {
    await expect(dlg).toContainText('File already exists');
    const text = (await dlg.textContent()) ?? '';
    const name = text.includes('deep.md') ? 'deep.md' : 'todo (2).txt';
    expect(answered).not.toContain(name);
    answered.push(name);
    await dlg.getByRole('button', { name: name === 'deep.md' ? 'Replace' : 'Skip' }).click();
  }
  await idle(page);
  expect(await readOpfs(page, 'docs/sub/deep.md')).toBe(await readOpfs(page, 'notes/sub/deep.md'));
  expect(await readOpfs(page, 'docs/sub/extra.txt')).toBe('keep me');
  expect(consoleErrors).toEqual([]);
});

test('F-8/F-9/F-10: delete → undo; trash → restore; delete permanently; empty trash; Shift+Delete confirms', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'docs');
  await row(page, 'data.json').click();
  await page.keyboard.press('Delete');
  const undo = toast(page, 'Moved “data.json” to the trash.');
  await expect(undo).toBeVisible();
  await expect(row(page, 'data.json')).toHaveCount(0);
  await expect(page.getByTestId('confirm-delete')).toHaveCount(0); // no confirmation for trash
  expect(await listOpfs(page, '.local-explorer-trash')).toHaveLength(1);
  await undo.getByTestId('toast-action').click();
  await expect(toast(page, 'Restored “data.json”.')).toBeVisible();
  await expect(row(page, 'data.json')).toHaveCount(1);
  // The trash folder is hidden from the listing.
  expect(await rowNames(page)).not.toContain('.local-explorer-trash');

  await selectRows(page, 'script.ts', 'page.html');
  await page.keyboard.press('Delete');
  await expect(toast(page, 'Moved 2 items to the trash.')).toBeVisible();
  await page.getByTestId('open-trash').click();
  const trash = page.getByTestId('trash-view');
  const items = trash.getByTestId('trash-item');
  await expect(items).toHaveCount(2);
  await expect(trash).toContainText('docs');
  await items.filter({ hasText: 'page.html' }).getByTestId('restore').click();
  await expect(items).toHaveCount(1);
  await trash.getByTestId('close-trash').click();
  await listed(page);
  await expect(row(page, 'page.html')).toHaveCount(1);
  await expect(row(page, 'script.ts')).toHaveCount(0);

  // Restore recreates a folder that no longer exists.
  await go(page, 'notes/sub');
  await row(page, 'deep.md').click();
  await page.keyboard.press('Delete');
  await go(page, 'notes');
  await row(page, 'sub').click();
  await page.keyboard.press('Shift+Delete');
  const confirm = page.getByTestId('confirm-delete');
  await expect(confirm).toContainText('cannot be undone');
  await expect(confirm).toContainText('1 item');
  await confirm.getByRole('button', { name: 'Delete' }).click();
  await expect(row(page, 'sub')).toHaveCount(0);
  await page.getByTestId('open-trash').click();
  await items.filter({ hasText: 'deep.md' }).getByTestId('restore').click();
  await expect(items).toHaveCount(1);
  expect(await readOpfs(page, 'notes/sub/deep.md')).toContain('#');

  // Delete permanently from the trash, then empty it.
  await items.getByTestId('delete-forever').click();
  await confirm.getByRole('button', { name: 'Delete' }).click();
  await expect(trash.getByTestId('trash-empty')).toBeVisible();
  await trash.getByTestId('close-trash').click();
  await row(page, 'todo.txt').click();
  await page.keyboard.press('Delete');
  await expect(toast(page, 'Moved “todo.txt” to the trash.')).toBeVisible();
  await page.getByTestId('open-trash').click();
  await expect(items).toHaveCount(1);
  await trash.getByTestId('empty-trash').click();
  const emptyDlg = page.getByTestId('confirm-empty-trash');
  await expect(emptyDlg).toContainText('cannot be undone');
  await emptyDlg.getByRole('button', { name: 'Delete' }).click();
  await expect(trash.getByTestId('trash-empty')).toBeVisible();
  expect(await listOpfs(page, '')).not.toContain('.local-explorer-trash');

  // Shift+Delete: Cancel keeps the file; Delete removes it without trashing.
  await trash.getByTestId('close-trash').click();
  await go(page, 'docs');
  await row(page, 'sample.pdf').click();
  await page.keyboard.press('Shift+Delete');
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(row(page, 'sample.pdf')).toHaveCount(1);
  await page.keyboard.press('Shift+Delete');
  await confirm.getByRole('button', { name: 'Delete' }).click();
  await expect(row(page, 'sample.pdf')).toHaveCount(0);
  expect(await listOpfs(page, '')).not.toContain('.local-explorer-trash');
  expect(consoleErrors).toEqual([]);
});

test('F-11/F-13: Ctrl+D duplicates as "name (copy).ext"; Copy relative path', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'notes');
  await row(page, 'todo.txt').click();
  await page.keyboard.press('Control+d');
  await expect(row(page, 'todo (copy).txt')).toHaveAttribute('aria-selected', 'true');
  await row(page, 'todo.txt').click();
  await page.keyboard.press('Control+d');
  await expect(row(page, 'todo (copy 2).txt')).toHaveCount(1);
  expect(await readOpfs(page, 'notes/todo (copy 2).txt')).toBe(
    await readOpfs(page, 'notes/todo.txt'),
  );
  await row(page, 'sub').click();
  await page.keyboard.press('Control+d');
  await expect(row(page, 'sub (copy)')).toHaveCount(1);
  expect(await listOpfs(page, 'notes/sub (copy)')).toEqual(await listOpfs(page, 'notes/sub'));
  expect(await readOpfs(page, 'notes/sub (copy)/deep.md')).toBe(
    await readOpfs(page, 'notes/sub/deep.md'),
  );

  await page.evaluate(() => {
    (window as unknown as { __copied: string[] }).__copied = [];
    navigator.clipboard.writeText = (t: string) => {
      (window as unknown as { __copied: string[] }).__copied.push(t);
      return Promise.resolve();
    };
  });
  await go(page, 'notes/sub');
  await row(page, 'deep.md').click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Copy relative path/ }).click();
  await expect(toast(page, 'Copied “notes/sub/deep.md”.')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __copied: string[] }).__copied)).toEqual(
    ['notes/sub/deep.md'],
  );
  expect(consoleErrors).toEqual([]);
});

test('F-5/F-6: drag to a folder moves, Ctrl copies, drop on a breadcrumb; OS files drop in with conflicts', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'notes');
  await row(page, 'todo.txt').dragTo(row(page, 'sub'));
  await expect(toast(page, 'Moved “todo.txt”.')).toBeVisible();
  await idle(page);
  await expect(row(page, 'todo.txt')).toHaveCount(0);
  expect(await listOpfs(page, 'notes/sub')).toContain('todo.txt');
  // Ctrl held: copy (synthetic events, because the modifier must be on the drag events).
  await page.evaluate(() => {
    const from = [...document.querySelectorAll('.rows [role="row"]')].find((r) =>
      r.textContent?.includes('other.md'),
    )!;
    const to = [...document.querySelectorAll('.rows [role="row"]')].find(
      (r) => r.getAttribute('data-path') === 'notes/img',
    )!;
    const dt = new DataTransfer();
    from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    to.dispatchEvent(
      new DragEvent('dragover', {
        bubbles: true,
        cancelable: true,
        dataTransfer: dt,
        ctrlKey: true,
      }),
    );
    to.dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, ctrlKey: true }),
    );
    from.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
  });
  await expect(toast(page, 'Copied “other.md”.')).toBeVisible();
  await idle(page);
  await expect(row(page, 'other.md')).toHaveCount(1);
  expect(await listOpfs(page, 'notes/img')).toContain('other.md');
  // Onto a breadcrumb segment.
  await openFolder(page, 'sub');
  await row(page, 'todo.txt').dragTo(page.locator('.crumb', { hasText: /^notes$/ }));
  await expect(toast(page, 'Moved “todo.txt”.').last()).toBeVisible();
  await idle(page);
  expect(await listOpfs(page, 'notes')).toContain('todo.txt');
  await expect(row(page, 'todo.txt')).toHaveCount(0);

  // OS drop (synthetic DataTransfer with File objects: the getAsFile() fallback).
  const dropFiles = (files: [string, string][]) =>
    page.evaluate((files) => {
      const dt = new DataTransfer();
      for (const [name, body] of files)
        dt.items.add(new File([body], name, { type: 'text/plain' }));
      const target = document.querySelector('[data-testid="rows"]')!;
      target.dispatchEvent(
        new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }),
      );
      target.dispatchEvent(
        new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }),
      );
    }, files);
  await dropFiles([
    ['dropped.txt', 'hello'],
    ['second.md', '# hi'],
  ]);
  await expect(toast(page, 'Copied 2 dropped items.')).toBeVisible();
  await idle(page);
  expect(await readOpfs(page, 'notes/sub/dropped.txt')).toBe('hello');
  await expect(row(page, 'second.md')).toHaveCount(1);
  await dropFiles([['dropped.txt', 'newer']]);
  const dlg = page.getByTestId('conflict-dialog');
  await dlg.getByRole('button', { name: 'Replace' }).click();
  await idle(page);
  expect(await readOpfs(page, 'notes/sub/dropped.txt')).toBe('newer');
  expect(consoleErrors).toEqual([]);
});

test('F-14: a copy or move that fails mid-way leaves no partial target and the source intact', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await writeOpfs(page, 'docs/big.bin', { repeat: 'x'.repeat(64 * 1024), times: 32 }); // 2 MB
  await go(page, 'docs');
  await page.evaluate(() => {
    window.__tabletop!.failCopiesAfter(256 * 1024);
    window.__tabletop!.forceMoveFallback(true);
  });
  await row(page, 'big.bin').click();
  await page.keyboard.press('Control+x');
  await go(page, 'notes');
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Control+v');
  const err = toast(page, /Move “big.bin” failed: .*big.bin/);
  await expect(err).toBeVisible();
  await idle(page);
  expect(await listOpfs(page, 'notes')).not.toContain('big.bin');
  expect((await readOpfs(page, 'docs/big.bin')).length).toBe(2 * 1024 * 1024);
  // A folder: nothing of it lands in the target.
  await writeOpfs(page, 'docs/folder/a.txt', 'a');
  await writeOpfs(page, 'docs/folder/z.bin', { repeat: 'z'.repeat(64 * 1024), times: 16 });
  await go(page, 'docs');
  await row(page, 'folder').click();
  await page.keyboard.press('Control+c');
  await go(page, 'notes');
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Control+v');
  await expect(toast(page, /Copy “folder” failed/)).toBeVisible();
  await idle(page);
  expect(await listOpfs(page, 'notes')).not.toContain('folder');
  expect(await listOpfs(page, 'docs/folder')).toEqual(['a.txt', 'z.bin']);
  // Trash of a folder (copy + delete) fails the same way: the folder stays put.
  await page.evaluate(() => window.__tabletop!.forceMoveFallback(true));
  await go(page, 'docs');
  await row(page, 'folder').click();
  await page.keyboard.press('Delete');
  await expect(toast(page, /to the trash failed/)).toBeVisible();
  await idle(page);
  await expect(row(page, 'folder')).toHaveCount(1);
  expect(await listOpfs(page, 'docs/folder')).toEqual(['a.txt', 'z.bin']);
  // Without the fault the same paste succeeds.
  await page.evaluate(() => window.__tabletop!.failCopiesAfter(null));
  await go(page, 'notes');
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Control+v');
  await idle(page);
  expect(await listOpfs(page, 'notes/folder')).toEqual(['a.txt', 'z.bin']);
  expect(consoleErrors).toEqual([]);
});

test('M-9: Delete in the lightbox trashes and advances; F2 renames', async ({
  context,
  extensionId,
  consoleErrors,
}) => {
  const page = await openApp(context, extensionId);
  await seed(page);
  await go(page, 'photos');
  await page.getByTestId('filter').fill('img1');
  await listed(page);
  await row(page, 'img1.jpg').dblclick();
  const lb = page.getByTestId('lightbox');
  await expect(lb).toBeVisible();
  const counter = page.getByTestId('lightbox-counter');
  const total = Number((await counter.textContent())!.split('/')[1]);
  await page.keyboard.press('F2');
  const dlg = page.getByTestId('rename-dialog');
  const input = dlg.getByTestId('dialog-input');
  await expect(input).toBeFocused();
  expect(
    await input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd]),
  ).toEqual([0, 4]);
  await page.keyboard.type('img10');
  await page.keyboard.press('Enter');
  await expect(dlg).toContainText('already'); // collision
  await input.fill('first.jpg');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('lightbox-name')).toHaveText('first.jpg');
  expect(await listOpfs(page, 'photos')).toContain('first.jpg');
  await page.keyboard.press('Delete');
  await expect(toast(page, 'Moved “first.jpg” to the trash.')).toBeVisible();
  await expect(counter).toHaveText(`1 / ${total - 1}`);
  await expect(page.getByTestId('lightbox-name')).not.toHaveText('first.jpg');
  expect(await listOpfs(page, 'photos')).not.toContain('first.jpg');
  await page.keyboard.press('Escape');
  await expect(lb).toHaveCount(0);
  await expect(row(page, 'first.jpg')).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});
