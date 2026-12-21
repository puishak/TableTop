// Helpers for E2E specs: open the app page and seed the OPFS demo root through the dev/E2E hooks.
import type { BrowserContext, Page } from '@playwright/test';
import { expect } from './extension';

export interface SeedOpts {
  large?: boolean;
}

export async function openApp(
  context: BrowserContext,
  extensionId: string,
  hash = '',
): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/app.html${hash}`);
  await expect(page.getByTestId('app-root')).toBeVisible();
  await page.waitForFunction(() => !!window.__tabletop);
  return page;
}

/** Seeds the demo root (without the 10k folder unless asked) and navigates to it. Returns its root id. */
export async function seed(page: Page, opts: SeedOpts = {}): Promise<string> {
  const id = await page.evaluate((o) => window.__tabletop!.seed({ large: o.large ?? false }), opts);
  await expect(page.getByTestId('file-list')).toBeVisible();
  await listed(page);
  return id;
}

/** Waits until the current folder's listing has finished streaming. */
export async function listed(page: Page, timeout?: number): Promise<void> {
  await expect(page.locator('[data-testid="file-list"][aria-busy="false"]')).toBeVisible({
    timeout,
  });
}

/** Names of the rendered rows, in display order (after the listing finished). */
export async function rowNames(page: Page): Promise<string[]> {
  await listed(page);
  return page.locator('.rows [role="row"] .name').allTextContents();
}

export function row(page: Page, name: string) {
  return page.locator(`.rows [role="row"]`, {
    has: page.locator('.name', { hasText: new RegExp(`^${escapeRe(name)}$`) }),
  });
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function openFolder(page: Page, name: string, timeout?: number): Promise<void> {
  await row(page, name).dblclick();
  await expect(page.locator('.crumb[aria-current="location"]')).toHaveText(name);
  await listed(page, timeout);
}

/** Navigates to a folder through the editable breadcrumb (Ctrl+L). */
export async function go(page: Page, path: string): Promise<void> {
  await page.getByTestId('file-list').focus();
  await page.keyboard.press('Control+l');
  await page.getByTestId('path-input').fill(path);
  await page.getByTestId('path-input').press('Enter');
  const last = path.split('/').filter(Boolean).pop();
  if (last) await expect(page.locator('.crumb[aria-current="location"]')).toHaveText(last);
  await listed(page);
}

/** Writes a file straight into the OPFS demo folder (simulates an outside change). */
export async function writeOpfs(
  page: Page,
  path: string,
  content: string | { repeat: string; times: number },
): Promise<void> {
  await page.evaluate(
    async ({ path, content }) => {
      let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('demo');
      const segs = path.split('/');
      const name = segs.pop()!;
      for (const s of segs) dir = await dir.getDirectoryHandle(s, { create: true });
      const fh = await dir.getFileHandle(name, { create: true });
      const w = await fh.createWritable();
      if (typeof content === 'string') await w.write(content);
      else {
        const chunk = content.repeat;
        for (let i = 0; i < content.times; i++) await w.write(chunk);
      }
      await w.close();
    },
    { path, content },
  );
}

/** Reads a file straight from the OPFS demo folder. */
export async function readOpfs(page: Page, path: string): Promise<string> {
  return page.evaluate(async (path) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('demo');
    const segs = path.split('/');
    const name = segs.pop()!;
    for (const s of segs) dir = await dir.getDirectoryHandle(s);
    return (await (await dir.getFileHandle(name)).getFile()).text();
  }, path);
}

/** Types into the CodeMirror editor at the end of the document. */
export async function typeInEditor(page: Page, text: string): Promise<void> {
  const content = page.locator('.cm-content');
  await expect(content).toBeVisible();
  await content.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(text);
}

/** Names in an OPFS demo folder, sorted ('' is the demo root). */
export async function listOpfs(page: Page, path: string): Promise<string[]> {
  return page.evaluate(async (path) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('demo');
    for (const s of path.split('/').filter(Boolean)) dir = await dir.getDirectoryHandle(s);
    const out: string[] = [];
    for await (const k of (dir as unknown as { keys(): AsyncIterable<string> }).keys())
      if (!k.endsWith('.crswap')) out.push(k); // Chrome's transient write-swap files, as the app hides them

    return out.sort();
  }, path);
}

/** Selects rows by name (first plain click, then Ctrl+click). */
export async function selectRows(page: Page, ...names: string[]): Promise<void> {
  for (const [i, n] of names.entries())
    await row(page, n).click({ modifiers: i === 0 ? [] : ['Control'] });
}
