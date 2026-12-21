// Runs the provider contract against FsAccessProvider on OPFS (spec §10.1), on the harness page
// served by `vite preview --mode harness`. One Playwright test per contract case.
import { test, expect, type Page } from '@playwright/test';
import { createRunner, type CaseResult } from '../contract/miniRunner';
import { defineSuites } from '../harness/suites';

const HARNESS = 'http://localhost:4173/tests/harness/contract.html';

// Collect the case names in Node (the suite only registers cases; nothing runs here).
const collector = createRunner();
defineSuites(collector.api, () => Promise.reject(new Error('not run in Node')));
const names = collector.names();

let results = new Map<string, CaseResult>();
let page: Page;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(600_000);
  page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HARNESS);
  const list = await page.evaluate(() => window.__runContract());
  results = new Map(list.map((r) => [r.name, r]));
  expect(errors).toEqual([]);
});

test.afterAll(async () => {
  await page?.close();
});

test('the harness ran every contract case', () => {
  expect([...results.keys()].sort()).toEqual([...names].sort());
});

test('native move() exists on OPFS handles, so the two suites take different paths', async () => {
  expect(
    await page.evaluate(() => typeof (FileSystemFileHandle.prototype as { move?: unknown }).move),
  ).toBe('function');
});

for (const name of names) {
  test(name, () => {
    const r = results.get(name);
    expect(r, `no result for ${name}`).toBeTruthy();
    expect(r!.error ?? '').toBe('');
    expect(r!.ok).toBe(true);
  });
}
