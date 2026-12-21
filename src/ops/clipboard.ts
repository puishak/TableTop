// F-4: the internal clipboard. Cut items render dimmed until pasted.
import { signal, computed } from '@preact/signals';
import type { Loc } from '../providers/types';

export interface Clip {
  mode: 'copy' | 'cut';
  items: Loc[];
}

export const clipboard = signal<Clip | null>(null);

/** "rootId\0path" keys of the cut items (for the dimmed rows). */
export const cutKeys = computed(
  () =>
    new Set(
      clipboard.value?.mode === 'cut'
        ? clipboard.value.items.map((l) => `${l.rootId}\0${l.path}`)
        : [],
    ),
);

export function isCut(loc: Loc): boolean {
  return cutKeys.value.has(`${loc.rootId}\0${loc.path}`);
}

export function setClipboard(mode: Clip['mode'], items: Loc[]): void {
  clipboard.value = items.length ? { mode, items } : null;
}
