// Thin wrapper over the chrome.* APIs the UI uses. On the Vite dev server (plain localhost page)
// chrome.* is missing, so it falls back to localStorage / window.open.

const hasChrome = typeof chrome !== 'undefined' && !!chrome.storage?.local;

export function isExtensionContext(): boolean {
  return hasChrome;
}

export async function storageGet<T>(key: string): Promise<T | undefined> {
  if (hasChrome) {
    const r = await chrome.storage.local.get(key);
    return r[key] as T | undefined;
  }
  const raw = localStorage.getItem(`tabletop:${key}`);
  return raw === null ? undefined : (JSON.parse(raw) as T);
}

export async function storageSet<T>(key: string, value: T): Promise<void> {
  if (hasChrome) {
    await chrome.storage.local.set({ [key]: value });
    return;
  }
  localStorage.setItem(`tabletop:${key}`, JSON.stringify(value));
}

export function extensionUrl(path: string): string {
  return hasChrome ? chrome.runtime.getURL(path) : new URL(`/${path}`, location.origin).href;
}

export async function openTab(url: string): Promise<void> {
  if (hasChrome && chrome.tabs) {
    await chrome.tabs.create({ url });
    return;
  }
  window.open(url, '_blank', 'noopener');
}

export async function openWindow(url: string): Promise<void> {
  if (hasChrome && chrome.windows) {
    await chrome.windows.create({ url });
    return;
  }
  window.open(url, '_blank', 'noopener,popup');
}
