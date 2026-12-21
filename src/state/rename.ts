// F-3: which row is being renamed inline. startRename resolves with the item's path afterwards (the new
// one after a rename, the old one when cancelled).
import { signal } from '@preact/signals';

export const renaming = signal<{ path: string } | null>(null);
let pending: ((path: string) => void) | null = null;

export function startRename(path: string): Promise<string> {
  pending?.(renaming.value?.path ?? path);
  renaming.value = { path };
  return new Promise((resolve) => {
    pending = resolve;
  });
}

/** Ends the inline rename; `path` is where the item is now. */
export function endRename(path: string): void {
  const p = pending;
  pending = null;
  renaming.value = null;
  p?.(path);
}
