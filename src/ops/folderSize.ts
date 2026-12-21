// B-14: folder size on demand, cancellable, with running totals.
import type { FileSystemProvider } from '../providers/types';
import { FsError } from '../providers/errors';

export interface SizeTotals {
  bytes: number;
  files: number;
  folders: number;
}

/** Walks `path` depth-first. Rejects with FsError('Aborted') when `signal` fires. */
export async function folderSize(
  p: FileSystemProvider,
  rootId: string,
  path: string,
  signal: AbortSignal,
  onProgress?: (t: SizeTotals) => void,
): Promise<SizeTotals> {
  const t: SizeTotals = { bytes: 0, files: 0, folders: 0 };
  let last = 0;
  const walk = async (dir: string): Promise<void> => {
    const subdirs: string[] = [];
    for await (const e of p.list(rootId, dir, signal)) {
      if (signal.aborted) throw new FsError('Aborted', dir);
      if (e.kind === 'directory') {
        t.folders++;
        subdirs.push(e.path);
      } else {
        t.files++;
        t.bytes += e.size ?? 0;
      }
      const now = Date.now();
      if (onProgress && now - last > 100) {
        last = now;
        onProgress({ ...t });
      }
    }
    for (const d of subdirs) await walk(d);
  };
  await walk(path);
  if (signal.aborted) throw new FsError('Aborted', path);
  onProgress?.({ ...t });
  return t;
}
