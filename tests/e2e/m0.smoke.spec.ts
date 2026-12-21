import { test, expect } from './support/extension';

test('action opens the app tab, and a second click focuses it instead of opening another', async ({
  context,
  serviceWorker,
  extensionId,
  consoleErrors,
}) => {
  const appUrl = `chrome-extension://${extensionId}/app.html`;

  const pagePromise = context.waitForEvent('page', (p) => p.url().startsWith(appUrl));
  await serviceWorker.evaluate(() =>
    (globalThis as unknown as { __openOrFocusApp: () => Promise<void> }).__openOrFocusApp(),
  );
  const page = await pagePromise;
  await expect(page.getByTestId('app-root')).toBeVisible();
  await expect(page).toHaveTitle('TableTop');

  await serviceWorker.evaluate(() =>
    (globalThis as unknown as { __openOrFocusApp: () => Promise<void> }).__openOrFocusApp(),
  );
  const appPages = context.pages().filter((p) => p.url().startsWith(appUrl));
  expect(appPages).toHaveLength(1);

  expect(consoleErrors).toEqual([]);
});

test('viewer.html loads', async ({ context, extensionId, consoleErrors }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/viewer.html`);
  await expect(page.getByTestId('viewer-root')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});
