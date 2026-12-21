// The current folder and its streamed listing (B-4, B-6, B-12).
import { signal, computed } from '@preact/signals';
import { provider } from '../app/services';
import type { Entry, Loc } from '../providers/types';
import { isFsError } from '../providers/errors';
import { settings, sort } from './settings';
import { visibleEntries } from './sorting';

export const current = signal<Loc | null>(null);
export const entries = signal<Entry[]>([]);
export const loading = signal(false);
export const listError = signal<string | null>(null);
export const filter = signal('');

export const visible = computed(() =>
  visibleEntries(entries.value, {
    showHidden: settings.value.showHidden,
    filter: filter.value,
    sort: sort.value,
  }),
);

const FIRST_PAINT_AFTER = 100; // entries
const FLUSH_MS = 150;

let controller: AbortController | null = null;
let unwatch: (() => void) | null = null;
const listeners = new Set<(loc: Loc, isRefresh: boolean) => void>();

/** Called after a new listing starts (selection resets on a new folder). */
export function onLocationChange(fn: (loc: Loc, isRefresh: boolean) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function sameLoc(a: Loc | null, b: Loc | null): boolean {
  return !!a && !!b && a.rootId === b.rootId && a.path === b.path;
}

/** Lists `loc`, streaming entries into `entries` (first rows early, then every 150 ms). */
export async function load(loc: Loc): Promise<void> {
  const isRefresh = sameLoc(current.value, loc);
  controller?.abort();
  const ac = new AbortController();
  controller = ac;
  if (!isRefresh) {
    filter.value = '';
    entries.value = [];
    unwatch?.();
    unwatch = null;
    if (provider.capabilities().watch && provider.watch) {
      unwatch = provider.watch(loc.rootId, loc.path, () => void refresh());
    }
  }
  current.value = loc;
  loading.value = true;
  listError.value = null;
  for (const l of listeners) l(loc, isRefresh);

  const buf: Entry[] = [];
  let last = performance.now();
  let painted = isRefresh; // a refresh keeps the old rows until the new list is complete
  try {
    for await (const e of provider.list(loc.rootId, loc.path, ac.signal)) {
      buf.push(e);
      const now = performance.now();
      if ((!painted && buf.length >= FIRST_PAINT_AFTER) || (!isRefresh && now - last > FLUSH_MS)) {
        entries.value = buf.slice();
        painted = true;
        last = now;
      }
    }
    if (ac.signal.aborted) return;
    entries.value = buf;
  } catch (e) {
    if (ac.signal.aborted || isFsError(e, 'Aborted')) return;
    entries.value = [];
    listError.value = e instanceof Error ? e.message : String(e);
  } finally {
    if (controller === ac) loading.value = false;
  }
}

export function refresh(): Promise<void> {
  return current.value ? load(current.value) : Promise.resolve();
}

/** Leaves any folder (e.g. its root was removed). */
export function clearLocation(): void {
  controller?.abort();
  unwatch?.();
  unwatch = null;
  current.value = null;
  entries.value = [];
  listError.value = null;
  loading.value = false;
}
