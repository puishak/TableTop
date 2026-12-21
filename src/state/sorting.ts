// Pure listing logic: hidden-file and name filtering, and sorting with folders first (B-4…B-7).
import type { Entry } from '../providers/types';
import { naturalCompare } from '../lib/naturalSort';
import { extname, isHidden } from '../lib/paths';

export type SortKey = 'name' | 'size' | 'modified' | 'type';
export interface SortSpec {
  key: SortKey;
  dir: 1 | -1;
}

export const TRASH_DIR = '.local-explorer-trash';

export function compareEntries(a: Entry, b: Entry, sort: SortSpec): number {
  if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1; // folders first, in both directions
  let c = 0;
  switch (sort.key) {
    case 'size':
      c = (a.size ?? 0) - (b.size ?? 0);
      break;
    case 'modified':
      c = (a.lastModified ?? 0) - (b.lastModified ?? 0);
      break;
    case 'type':
      c = naturalCompare(extname(a.name), extname(b.name));
      break;
    case 'name':
      break;
  }
  if (c === 0) c = naturalCompare(a.name, b.name);
  return c * sort.dir;
}

export function visibleEntries(
  entries: readonly Entry[],
  opts: { showHidden: boolean; filter: string; sort: SortSpec },
): Entry[] {
  const f = opts.filter.trim().toLowerCase();
  const out = entries.filter(
    (e) =>
      (opts.showHidden || (!isHidden(e.name) && e.name !== TRASH_DIR)) &&
      (f === '' || e.name.toLowerCase().includes(f)),
  );
  out.sort((a, b) => compareEntries(a, b, opts.sort));
  return out;
}
