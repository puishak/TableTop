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
  const at = new Map<string, number>(); // path → index in buf (progressive listings)
  let dirty = false;
  let painted = isRefresh; // a refresh keeps the old rows until the new list is complete
  let gone = false; // some entry vanished between listing and stat
  const settled = () => (gone ? buf.filter((e) => e.path) : buf.slice());
  const flush = () => {
    if (!dirty || ac.signal.aborted) return;
    entries.value = settled();
    painted = true;
    dirty = false;
  };
  // §9.1: with a progressive provider, names paint first and sizes/dates fill in as they resolve.
  const onDetail = (path: string, e: Entry | null) => {
    const i = at.get(path);
    if (i === undefined) return;
    if (e) buf[i] = e;
    else {
      buf[i] = { ...buf[i]!, name: '', path: '' }; // vanished: dropped by settled()
      gone = true;
    }
    dirty = true;
  };
  const timer = isRefresh ? null : setInterval(flush, FLUSH_MS);
  try {
    const stream = provider.listProgressive
      ? provider.listProgressive(loc.rootId, loc.path, ac.signal, onDetail)
      : provider.list(loc.rootId, loc.path, ac.signal);
    for await (const e of stream) {
      at.set(e.path, buf.length);
      buf.push(e);
      dirty = true;
      if (!painted && buf.length >= FIRST_PAINT_AFTER) flush();
    }
    if (ac.signal.aborted) return;
    entries.value = gone ? buf.filter((e) => e.path) : buf;
  } catch (e) {
    if (ac.signal.aborted || isFsError(e, 'Aborted')) return;
    entries.value = [];
    listError.value = e instanceof Error ? e.message : String(e);
  } finally {
    if (timer) clearInterval(timer);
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
