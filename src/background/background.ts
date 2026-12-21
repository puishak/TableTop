// Service worker: only opens/focuses the app tab on toolbar action click. No file logic (§2.2).
// Uses runtime.getContexts (Chrome 116+) to find our own app tab, so no "tabs" permission is needed.

const APP_PATH = 'app.html';

export async function openOrFocusApp(): Promise<void> {
  const appUrl = chrome.runtime.getURL(APP_PATH);
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.TAB],
  });
  const existing = contexts.find(
    (c) => c.documentUrl !== undefined && c.documentUrl.startsWith(appUrl) && c.tabId >= 0,
  );
  if (existing) {
    await chrome.tabs.update(existing.tabId, { active: true });
    if (existing.windowId >= 0) await chrome.windows.update(existing.windowId, { focused: true });
    return;
  }
  await chrome.tabs.create({ url: appUrl });
}

chrome.action.onClicked.addListener(() => {
  void openOrFocusApp();
});

// Exposed so E2E tests can trigger the same path as an action click
// (Playwright cannot click the browser toolbar).
(globalThis as unknown as { __openOrFocusApp: typeof openOrFocusApp }).__openOrFocusApp =
  openOrFocusApp;
