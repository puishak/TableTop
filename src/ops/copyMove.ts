// F-4/F-5/F-11: copy, move and duplicate through the operation queue. Integrity (F-14) is the
// provider's transfer engine: a move deletes its source only after the copy succeeded, and a failed or
// cancelled item leaves no partial target.
import type { Entry, FileSystemProvider, Loc } from '../providers/types';
import { FsError } from '../providers/errors';
import { basename, join } from '../lib/paths';
import { copyName, uniqueName } from '../lib/conflictNames';
import { conflictResolver, type AskConflict } from './conflicts';
import { enqueue } from './queue';

function what(items: { path: string }[]): string {
  const one = items.length === 1 ? items[0] : undefined;
  return one ? `“${basename(one.path)}”` : `${items.length} items`;
}

/** Copies or moves `items` into `destDir`. Resolves true when every item was handled. */
export async function transferItems(
  p: FileSystemProvider,
  mode: 'copy' | 'move',
  items: Loc[],
  destDir: Loc,
  ask: AskConflict,
): Promise<boolean> {
  if (items.length === 0) return true;
  const verb = mode === 'copy' ? 'Copy' : 'Move';
  const r = await enqueue(
    `${verb} ${what(items)}`,
    async ({ signal, progress }) => {
      const onConflict = conflictResolver(ask);
      let done = 0;
      for (const src of items) {
        if (signal.aborted) throw new FsError('Aborted', src.path);
        const step = (pr: { bytesDone: number; bytesTotal?: number; currentPath: string }) =>
          progress({ ...pr, itemsDone: done, itemsTotal: items.length });
        if (mode === 'copy') await p.copy(src, destDir, { onConflict }, step, signal);
        else await p.move(src, destDir, { onConflict }, step, signal);
        done++;
      }
      return true;
    },
    () => ({ message: `${mode === 'copy' ? 'Copied' : 'Moved'} ${what(items)}.` }),
  );
  return r === true;
}

async function names(p: FileSystemProvider, dir: Loc): Promise<string[]> {
  const out: string[] = [];
  for await (const e of p.list(dir.rootId, dir.path)) out.push(e.name);
  return out;
}

/**
 * F-11: "name (copy).ext" next to each item. The copy is made under the engine's "keep both" name
 * (known in advance: the first free "name (n)"), then renamed. Resolves with the new paths.
 */
export async function duplicateItems(
  p: FileSystemProvider,
  dir: Loc,
  items: Entry[],
): Promise<string[]> {
  const r = await enqueue(
    `Duplicate ${what(items)}`,
    async ({ signal }) => {
      const made: string[] = [];
      for (const e of items) {
        if (signal.aborted) throw new FsError('Aborted', e.path);
        const isDir = e.kind === 'directory';
        const taken = await names(p, dir);
        const interim = uniqueName(e.name, taken, isDir);
        await p.copy(
          { rootId: dir.rootId, path: e.path },
          dir,
          { onConflict: () => Promise.resolve({ choice: 'keepBoth', applyToAll: false }) },
          undefined,
          signal,
        );
        const target = copyName(e.name, [...taken, interim], isDir);
        // If this rename fails, the copy stays under its interim name and the toast names the error.
        await p.rename(dir.rootId, join(dir.path, interim), target);
        made.push(join(dir.path, target));
      }
      return made;
    },
    () => ({ message: `Duplicated ${what(items)}.` }),
  );
  return r ?? [];
}
