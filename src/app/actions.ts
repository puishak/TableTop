// User-level actions shared by the list, keyboard handling and menus.
import type { Entry } from '../providers/types';
import { current } from '../state/location';
import { navigate } from '../state/history';

/** Double-click / Enter: folders navigate; files open in the in-app viewer (spec §7.1). */
export function openEntry(e: Entry): void {
  const c = current.value;
  if (!c) return;
  if (e.kind === 'directory') {
    void navigate({ rootId: c.rootId, path: e.path });
    return;
  }
  fileOpener?.(e);
}

/** Set by the viewer layer (M2) so this module stays free of viewer code. */
let fileOpener: ((e: Entry) => void) | null = null;
export function setFileOpener(fn: (e: Entry) => void): void {
  fileOpener = fn;
}

/** Moves keyboard focus back to the file list. */
export function focusList(): void {
  document.querySelector<HTMLElement>('[data-testid="file-list"]')?.focus();
}
