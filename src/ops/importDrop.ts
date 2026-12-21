// F-6: copies items dropped from the OS into a folder, with F-7 conflicts. On failure or cancel,
// everything this import created is removed again (F-14); the OS files are only read.
import type { Entry, FileSystemProvider, Loc } from '../providers/types';
import type { Dropped } from '../providers/dropped';
import { FsError } from '../providers/errors';
import { join } from '../lib/paths';
import { uniqueName } from '../lib/conflictNames';
import { conflictResolver, type AskConflict } from './conflicts';
import { enqueue } from './queue';

export async function importDropped(
  p: FileSystemProvider,
  items: Dropped[],
  destDir: Loc,
  ask: AskConflict,
): Promise<boolean> {
  if (items.length === 0) return true;
  const { rootId } = destDir;
  const label =
    items.length === 1 ? `Copy “${items[0]!.name}”` : `Copy ${items.length} dropped items`;
  const r = await enqueue(
    label,
    async ({ signal, progress }) => {
      const onConflict = conflictResolver(ask);
      const created: string[] = [];
      let files = 0;
      let bytes = 0;
      const children = async (dir: string): Promise<Entry[]> => {
        const out: Entry[] = [];
        for await (const e of p.list(rootId, dir)) out.push(e);
        return out;
      };
      const put = async (it: Dropped, dir: string): Promise<void> => {
        if (signal.aborted) throw new FsError('Aborted', join(dir, it.name));
        const kids = await children(dir);
        const clash = kids.find((k) => k.name.toLowerCase() === it.name.toLowerCase());
        let name = it.name;
        let reuse = false; // overwrite a file / merge into a folder
        if (clash) {
          const c = await onConflict({
            src: { rootId: '', path: it.name },
            dest: { rootId, path: clash.path },
            kind: it.kind,
          });
          if (c.choice === 'skip') return;
          if (c.choice === 'replace' && clash.kind === it.kind) {
            reuse = true;
            name = clash.name;
          } else
            name = uniqueName(
              it.name,
              kids.map((k) => k.name),
              it.kind === 'directory',
            );
        }
        const path = join(dir, name);
        if (it.kind === 'file') {
          const f = await it.file();
          await p.writeFile(rootId, path, f, { overwrite: reuse });
          if (!reuse) created.push(path);
          files++;
          bytes += f.size;
          progress({ bytesDone: bytes, itemsDone: files, currentPath: path });
        } else {
          if (!reuse) {
            await p.createDirectory(rootId, path);
            created.push(path);
          }
          for (const c of await it.children()) await put(c, path);
        }
      };
      try {
        for (const it of items) await put(it, destDir.path);
      } catch (e) {
        for (const path of created.reverse())
          await p.delete(rootId, path, { permanent: true }).catch(() => {});
        throw e;
      }
      return true;
    },
    () => ({ message: `${label.replace(/^Copy/, 'Copied')}.` }),
  );
  return r === true;
}
