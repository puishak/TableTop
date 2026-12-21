// In-memory FileSystemProvider for unit tests (spec §2.3). Mirrors OPFS semantics: case-sensitive names,
// atomic file writes, and the shared transfer engine for copy/move.
import { FsError } from './errors';
import { renameEntry, transfer, type TransferPrimitives } from './transfer';
import type {
  ConflictOpts,
  Entry,
  FaultHooks,
  FileSystemProvider,
  Loc,
  ProgressCb,
  ProviderCapabilities,
  RootInfo,
} from './types';
import { basename, dirname, join, segments } from '../lib/paths';
import { validateName } from '../lib/names';

interface MemFile {
  kind: 'file';
  data: Blob;
  lastModified: number;
}
interface MemDir {
  kind: 'directory';
  children: Map<string, MemNode>;
  lastModified: number;
}
type MemNode = MemFile | MemDir;

const CHUNK = 64 * 1024;

let clock = 0;
/** Strictly increasing timestamps, so back-to-back writes still change lastModified. */
function now(): number {
  clock = Math.max(clock + 1, Date.now());
  return clock;
}

export class MemoryProvider implements FileSystemProvider {
  private roots = new Map<string, { info: RootInfo; dir: MemDir; granted: boolean }>();
  private nextId = 1;
  faults: FaultHooks | null = null;
  /** When false, move() and rename() use the copy-then-delete fallback (exercised by the contract). */
  nativeMoveEnabled = true;

  /** Test helper: adds a root directly (addRoot() would open a picker). */
  createRoot(name: string, opts: { granted?: boolean } = {}): RootInfo {
    const info: RootInfo = { id: `mem-${this.nextId++}`, name, provider: 'fsaccess' };
    this.roots.set(info.id, {
      info,
      dir: { kind: 'directory', children: new Map(), lastModified: now() },
      granted: opts.granted ?? true,
    });
    return info;
  }

  /** Test helper: simulate a root that lost its permission after a restart. */
  setGranted(rootId: string, granted: boolean): void {
    const r = this.roots.get(rootId);
    if (r) r.granted = granted;
  }

  async listRoots(): Promise<RootInfo[]> {
    return [...this.roots.values()].map((r) => r.info);
  }
  async addRoot(): Promise<RootInfo> {
    throw new FsError('Unsupported', '', 'MemoryProvider has no picker; use createRoot().');
  }
  async removeRoot(rootId: string): Promise<void> {
    this.roots.delete(rootId);
  }
  async ensurePermission(rootId: string): Promise<boolean> {
    const r = this.roots.get(rootId);
    return !!r?.granted;
  }

  capabilities(): ProviderCapabilities {
    return {
      realTrash: false,
      openInOsApp: false,
      absolutePaths: false,
      watch: false,
      nativeMove: this.nativeMoveEnabled,
    };
  }

  async *list(rootId: string, dirPath: string, signal?: AbortSignal): AsyncIterable<Entry> {
    const dir = this.dirAt(rootId, dirPath);
    for (const [name, node] of [...dir.children]) {
      if (signal?.aborted) throw new FsError('Aborted', dirPath);
      yield toEntry(join(dirPath, name), node);
    }
    if (signal?.aborted) throw new FsError('Aborted', dirPath);
  }

  async stat(rootId: string, path: string): Promise<Entry> {
    if (segments(path).length === 0) {
      const r = this.root(rootId);
      return { name: r.info.name, path: '', kind: 'directory', lastModified: r.dir.lastModified };
    }
    return toEntry(path, this.nodeAt(rootId, path));
  }

  async readFile(rootId: string, path: string): Promise<File> {
    const n = this.nodeAt(rootId, path);
    if (n.kind !== 'file') throw new FsError('TypeMismatch', path);
    return new File([n.data], basename(path), { lastModified: n.lastModified, type: n.data.type });
  }

  async writeFile(
    rootId: string,
    path: string,
    data: Blob | string,
    opts: { overwrite?: boolean } = {},
  ) {
    const parent = this.dirAt(rootId, dirname(path));
    const name = basename(path);
    this.checkName(name, path);
    const existing = parent.children.get(name);
    if (existing?.kind === 'directory') throw new FsError('TypeMismatch', path);
    if (existing && !opts.overwrite) throw new FsError('Exists', path);
    const blob = typeof data === 'string' ? new Blob([data], { type: 'text/plain' }) : data;
    parent.children.set(name, { kind: 'file', data: blob, lastModified: now() });
    parent.lastModified = now();
  }

  async createDirectory(rootId: string, path: string): Promise<void> {
    const parent = this.dirAt(rootId, dirname(path));
    const name = basename(path);
    this.checkName(name, path);
    if (parent.children.has(name)) throw new FsError('Exists', path);
    parent.children.set(name, { kind: 'directory', children: new Map(), lastModified: now() });
    parent.lastModified = now();
  }

  async rename(rootId: string, path: string, newName: string): Promise<void> {
    if (segments(path).length === 0)
      throw new FsError('NotAllowed', path, 'A root folder cannot be renamed.');
    this.checkName(newName, join(dirname(path), newName));
    await renameEntry(this.primitives(), { rootId, path }, newName);
  }

  async copy(
    src: Loc,
    destDir: Loc,
    opts: ConflictOpts,
    progress?: ProgressCb,
    signal?: AbortSignal,
  ) {
    await transfer(this.primitives(), {
      mode: 'copy',
      src,
      destDir,
      opts,
      progress,
      signal,
      faults: this.faults ?? undefined,
    });
  }

  async move(
    src: Loc,
    destDir: Loc,
    opts: ConflictOpts,
    progress?: ProgressCb,
    signal?: AbortSignal,
  ) {
    await transfer(this.primitives(), {
      mode: 'move',
      src,
      destDir,
      opts,
      progress,
      signal,
      faults: this.faults ?? undefined,
    });
  }

  async delete(rootId: string, path: string, opts: { permanent: boolean }): Promise<void> {
    if (!opts.permanent)
      throw new FsError('Unsupported', path, 'This provider has no system trash.');
    if (segments(path).length === 0)
      throw new FsError('NotAllowed', path, 'A root folder cannot be deleted.');
    const parent = this.dirAt(rootId, dirname(path));
    if (!parent.children.delete(basename(path))) throw new FsError('NotFound', path);
    parent.lastModified = now();
  }

  // ---- internals ----

  private checkName(name: string, path: string) {
    if (validateName(name)) throw new FsError('InvalidName', path);
  }

  private root(rootId: string) {
    const r = this.roots.get(rootId);
    if (!r) throw new FsError('NotFound', '', `Unknown root "${rootId}".`);
    if (!r.granted) throw new FsError('NotAllowed', '');
    return r;
  }

  private nodeAt(rootId: string, path: string): MemNode {
    let node: MemNode = this.root(rootId).dir;
    for (const seg of segments(path)) {
      if (node.kind !== 'directory') throw new FsError('NotFound', path);
      const next: MemNode | undefined = node.children.get(seg);
      if (!next) throw new FsError('NotFound', path);
      node = next;
    }
    return node;
  }

  private dirAt(rootId: string, path: string): MemDir {
    const n = this.nodeAt(rootId, path);
    if (n.kind !== 'directory') throw new FsError('TypeMismatch', path);
    return n;
  }

  private primitives(): TransferPrimitives {
    return {
      stat: (l) => this.stat(l.rootId, l.path),
      children: async (l) => {
        const out: Entry[] = [];
        for await (const e of this.list(l.rootId, l.path)) out.push(e);
        return out;
      },
      mkdir: (l) => this.createDirectory(l.rootId, l.path),
      copyFile: async (s, d, onChunk, signal) => {
        const src = this.nodeAt(s.rootId, s.path);
        if (src.kind !== 'file') throw new FsError('TypeMismatch', s.path);
        const destParent = this.dirAt(d.rootId, dirname(d.path));
        const existing = destParent.children.get(basename(d.path));
        if (existing?.kind === 'directory') throw new FsError('TypeMismatch', d.path);
        // Stream in chunks into a buffer; commit only at the end (atomic, like a FS Access swap file).
        const parts: Blob[] = [];
        let written = 0;
        do {
          if (signal?.aborted) throw new FsError('Aborted', s.path);
          const part = src.data.slice(written, written + CHUNK);
          parts.push(part);
          written += part.size;
          await Promise.resolve();
          onChunk(written);
        } while (written < src.data.size);
        destParent.children.set(basename(d.path), {
          kind: 'file',
          data: new Blob(parts, { type: src.data.type }),
          lastModified: now(),
        });
      },
      remove: (l) => this.delete(l.rootId, l.path, { permanent: true }),
      nativeMove: async (s, destDir, newName) => {
        if (!this.nativeMoveEnabled || s.rootId !== destDir.rootId) return false;
        const srcParent = this.dirAt(s.rootId, dirname(s.path));
        const node = srcParent.children.get(basename(s.path));
        if (!node) throw new FsError('NotFound', s.path);
        const dest = this.dirAt(destDir.rootId, destDir.path);
        srcParent.children.delete(basename(s.path));
        dest.children.set(newName, node);
        return true;
      },
    };
  }
}

function toEntry(path: string, n: MemNode): Entry {
  if (n.kind === 'directory')
    return { name: basename(path), path, kind: 'directory', lastModified: n.lastModified };
  return {
    name: basename(path),
    path,
    kind: 'file',
    size: n.data.size,
    lastModified: n.lastModified,
    ...(n.data.type ? { mime: n.data.type } : {}),
  };
}
