// Persists granted root handles in IndexedDB (spec §2.1) via idb-keyval.
import { createStore, get, set } from 'idb-keyval';

export interface StoredRoot {
  id: string;
  name: string;
  handle: FileSystemDirectoryHandle;
  addedAt: number;
}

export interface RootStore {
  load(): Promise<StoredRoot[]>;
  save(roots: StoredRoot[]): Promise<void>;
}

const KEY = 'roots';

export function idbRootStore(): RootStore {
  const store = createStore('tabletop', 'kv');
  return {
    load: async () => (await get<StoredRoot[]>(KEY, store)) ?? [],
    save: (roots) => set(KEY, roots, store),
  };
}

/** Non-persistent store (contract harness). */
export function memoryRootStore(): RootStore {
  let roots: StoredRoot[] = [];
  return {
    load: async () => roots,
    save: async (r) => {
      roots = r;
    },
  };
}
