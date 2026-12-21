// How a document viewer navigates (MD-4 links) and who may veto leaving it (MD-6 unsaved changes).
// The app and viewer.html install their own handlers.
import { signal } from '@preact/signals';
import type { Loc } from '../../providers/types';
import { openInNewTab } from '../../app/open';

export interface DocNav {
  /** Show another file in the same viewer (after the leave guards allow it). */
  openFile(loc: Loc, hash?: string): void;
  /** Show a folder in the explorer. */
  openFolder(loc: Loc): void;
}

let nav: DocNav = {
  openFile: (loc) => void openInNewTab(loc),
  openFolder: (loc) => void openInNewTab(loc, 'directory'),
};
export function setDocNav(n: DocNav): void {
  nav = n;
}
export function docNav(): DocNav {
  return nav;
}

/** The open document has unsaved changes (shown as ● in titles). */
export const docDirty = signal(false);
/** Anchor to scroll to once the next document has rendered. */
export const pendingAnchor = signal<string | null>(null);
/** Mode to open the next document in (F-2 opens new files in the editor). */
export const nextDocMode = signal<'edit' | null>(null);

type Guard = () => Promise<boolean> | boolean;
const guards: Guard[] = [];

export function addLeaveGuard(g: Guard): () => void {
  guards.push(g);
  return () => {
    const i = guards.indexOf(g);
    if (i >= 0) guards.splice(i, 1);
  };
}

/** True when every guard allows leaving the current document. */
export async function canLeave(): Promise<boolean> {
  for (const g of [...guards]) if (!(await g())) return false;
  return true;
}
