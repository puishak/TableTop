// User settings, persisted in chrome.storage.local (spec §2.1). Sort order is per session (B-5).
import { signal, effect } from '@preact/signals';
import { storageGet, storageSet } from '../lib/chromeApi';
import type { SortSpec } from './sorting';

export interface Settings {
  showHidden: boolean;
  view: 'list' | 'grid';
  theme: 'system' | 'light' | 'dark';
  lightboxWrap: boolean;
  videoAutoplay: boolean;
  audioInLightbox: boolean;
  mdMode: 'read' | 'edit' | 'split';
  previewPane: boolean;
  filmstrip: boolean;
  mdOutline: boolean;
  /** B-11: pinned folders. */
  favorites: { rootId: string; path: string }[];
}

export const DEFAULT_SETTINGS: Settings = {
  showHidden: false,
  view: 'list',
  theme: 'system',
  lightboxWrap: false,
  videoAutoplay: true,
  audioInLightbox: false,
  mdMode: 'read',
  previewPane: false,
  filmstrip: false,
  mdOutline: true,
  favorites: [],
};

const KEY = 'settings';
export const settings = signal<Settings>({ ...DEFAULT_SETTINGS });

export async function loadSettings(): Promise<void> {
  const stored = await storageGet<Partial<Settings>>(KEY);
  settings.value = { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
}

export function updateSettings(patch: Partial<Settings>): void {
  settings.value = { ...settings.value, ...patch };
  void storageSet(KEY, settings.value);
}

const SORT_KEY = 'tabletop:sort';
function loadSort(): SortSpec {
  try {
    const raw = sessionStorage.getItem(SORT_KEY);
    if (raw) return JSON.parse(raw) as SortSpec;
  } catch {
    /* ignore */
  }
  return { key: 'name', dir: 1 };
}
export const sort = signal<SortSpec>(
  typeof sessionStorage === 'undefined' ? { key: 'name', dir: 1 } : loadSort(),
);
if (typeof sessionStorage !== 'undefined') {
  effect(() => sessionStorage.setItem(SORT_KEY, JSON.stringify(sort.value)));
}

/** Clicking a column header: sort by it, or reverse if it is already the key (B-5). */
export function toggleSort(key: SortSpec['key']): void {
  const s = sort.value;
  sort.value = s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 };
}
