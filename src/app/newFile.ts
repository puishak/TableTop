// F-2: new text file (Ctrl+Alt+N or the toolbar): choose .md (default) or .txt, create "Untitled.md"
// (de-duplicated) and open it in the editor. Inline rename before editing arrives with M5.
import { provider } from './services';
import { current, entries, refresh } from '../state/location';
import { selectPath } from '../state/selection';
import { uniqueName } from '../lib/conflictNames';
import { join } from '../lib/paths';
import { ask } from '../components/Dialog';
import { nextDocMode } from '../components/viewers/nav';
import { viewing } from '../components/ViewerOverlay';

/** Creates the file and returns its path; null if cancelled. */
export async function createTextFile(ext: 'md' | 'txt'): Promise<string | null> {
  const c = current.value;
  if (!c) return null;
  const name = uniqueName(
    `Untitled.${ext}`,
    entries.value.map((e) => e.name),
  );
  const path = join(c.path, name);
  await provider.writeFile(c.rootId, path, '');
  await refresh();
  selectPath(path);
  return path;
}

/** Hook for M5: rename inline first, then open the editor. */
export const newFileHooks: { afterCreate?: (path: string) => Promise<void> } = {};

export async function newTextFile(): Promise<void> {
  const c = current.value;
  if (!c) return;
  const r = await ask({
    title: 'New text file',
    message: 'Which kind of file?',
    buttons: [
      { id: 'md', label: 'Markdown (.md)', primary: true },
      { id: 'txt', label: 'Text (.txt)' },
      { id: 'cancel', label: 'Cancel' },
    ],
    cancelId: 'cancel',
    testId: 'new-file-dialog',
  });
  if (r.id !== 'md' && r.id !== 'txt') return;
  const path = await createTextFile(r.id);
  if (!path) return;
  if (newFileHooks.afterCreate) await newFileHooks.afterCreate(path);
  nextDocMode.value = 'edit';
  viewing.value = {
    rootId: c.rootId,
    path: newFileHooks.afterCreate ? await currentPathOf(path) : path,
  };
}

/** After an inline rename the file may have a new name: the selection holds it. */
async function currentPathOf(path: string): Promise<string> {
  const { selectedEntries } = await import('../state/selection');
  return selectedEntries.value[0]?.path ?? path;
}
