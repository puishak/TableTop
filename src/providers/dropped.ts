// F-6: files and folders dropped from the OS file manager. Only providers may touch FileSystemHandle
// objects (CLAUDE.md rule 1), so this wraps them in plain readers that the ops layer copies from.

export type Dropped =
  | { kind: 'file'; name: string; file(): Promise<File> }
  | { kind: 'directory'; name: string; children(): Promise<Dropped[]> };

type HandleItem = DataTransferItem & {
  getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
};

function fromHandle(h: FileSystemHandle): Dropped {
  if (h.kind === 'file') {
    return { kind: 'file', name: h.name, file: () => (h as FileSystemFileHandle).getFile() };
  }
  const dir = h as FileSystemDirectoryHandle;
  return {
    kind: 'directory',
    name: h.name,
    children: async () => {
      const out: Dropped[] = [];
      for await (const c of dir.values()) out.push(fromHandle(c));
      return out;
    },
  };
}

/** True when the drag carries OS files (not an internal drag). */
export function hasOsFiles(dt: DataTransfer | null): boolean {
  return !!dt && Array.from(dt.types).includes('Files');
}

/**
 * Reads a drop. Must be called synchronously inside the drop event: the DataTransfer items expire after
 * it. Uses getAsFileSystemHandle() (folders included) and falls back to getAsFile() (files only).
 */
export function readDropped(dt: DataTransfer): Promise<Dropped[]> {
  const pending: Promise<Dropped | null>[] = [];
  for (const item of Array.from(dt.items) as HandleItem[]) {
    if (item.kind !== 'file') continue;
    const file = item.getAsFile();
    const handle = item.getAsFileSystemHandle
      ? item.getAsFileSystemHandle().catch(() => null)
      : Promise.resolve(null);
    pending.push(
      handle.then((h): Dropped | null => {
        if (h) return fromHandle(h);
        if (file) return { kind: 'file', name: file.name, file: () => Promise.resolve(file) };
        return null;
      }),
    );
  }
  return Promise.all(pending).then((xs) => xs.filter((x): x is Dropped => x !== null));
}
