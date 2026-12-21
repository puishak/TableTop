// FileSystemProvider over the File System Access API (spec §2.1, §2.4). The only module, with its
// helpers in src/providers, that touches FileSystemHandle APIs.
import { FsError, toFsError } from './errors';
import { idbRootStore, type RootStore, type StoredRoot } from './rootStore';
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

type MovableHandle = FileSystemHandle & {
  move?: (dest: FileSystemDirectoryHandle, newName: string) => Promise<void>;
};

interface FileSystemObserverLike {
  observe(handle: FileSystemHandle, opts?: { recursive?: boolean }): Promise<void>;
  disconnect(): void;
}
type FileSystemObserverCtor = new (cb: () => void) => FileSystemObserverLike;

/** getFile() calls in flight while listing (metadata for size and modified time). */
const LIST_CONCURRENCY = 128;

export interface FsAccessOptions {
  store?: RootStore;
  /** Forces the copy-then-delete fallback for move/rename (the contract runs both paths). */
  forceMoveFallback?: boolean;
}

/** Suffix of Chrome's swap files for createWritable(); hidden from listings. */
const SWAP_SUFFIX = '.crswap';

export class FsAccessProvider implements FileSystemProvider {
  private store: RootStore;
  private roots: Promise<Map<string, StoredRoot>> | null = null;
  /** Test hook: copy then delete instead of native move(). */
  forceMoveFallback: boolean;
  faults: FaultHooks | null = null;
  /** Dev/E2E hook: roots that behave as if permission was lost (B-2 reconnect UI). */
  readonly simulatedLocked = new Set<string>();

  constructor(opts: FsAccessOptions = {}) {
    this.store = opts.store ?? idbRootStore();
    this.forceMoveFallback = opts.forceMoveFallback ?? false;
  }

  // ---- roots ----

  private load(): Promise<Map<string, StoredRoot>> {
    this.roots ??= this.store.load().then((list) => new Map(list.map((r) => [r.id, r])));
    return this.roots;
  }

  private async persist(): Promise<void> {
    const map = await this.load();
    await this.store.save([...map.values()]);
  }

  /** Re-reads roots from storage (another tab may have added or removed one). */
  reload(): void {
    this.roots = null;
  }

  async listRoots(): Promise<RootInfo[]> {
    const map = await this.load();
    return [...map.values()]
      .sort((a, b) => a.addedAt - b.addedAt)
      .map((r) => ({ id: r.id, name: r.name, provider: 'fsaccess' as const }));
  }

  async addRoot(): Promise<RootInfo> {
    let handle: FileSystemDirectoryHandle;
    try {
      handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    } catch (e) {
      throw toFsError(e, '');
    }
    return this.addRootHandle(handle);
  }

  /** Adds an already-obtained directory handle (OPFS roots, tests). Re-uses an existing root for the same folder. */
  async addRootHandle(
    handle: FileSystemDirectoryHandle,
    name = handle.name || 'Folder',
  ): Promise<RootInfo> {
    const map = await this.load();
    for (const r of map.values()) {
      if (await r.handle.isSameEntry(handle))
        return { id: r.id, name: r.name, provider: 'fsaccess' };
    }
    const stored: StoredRoot = { id: crypto.randomUUID(), name, handle, addedAt: Date.now() };
    map.set(stored.id, stored);
    await this.persist();
    return { id: stored.id, name: stored.name, provider: 'fsaccess' };
  }

  async removeRoot(rootId: string): Promise<void> {
    const map = await this.load();
    map.delete(rootId);
    await this.persist();
  }

  async ensurePermission(rootId: string, mode: 'read' | 'readwrite'): Promise<boolean> {
    const r = (await this.load()).get(rootId);
    if (!r) return false;
    if (this.simulatedLocked.has(rootId)) {
      // Behaves like requestPermission: only a user gesture can grant it.
      if (navigator.userActivation?.isActive) {
        this.simulatedLocked.delete(rootId);
        return true;
      }
      return false;
    }
    try {
      if ((await r.handle.queryPermission({ mode })) === 'granted') return true;
      return (await r.handle.requestPermission({ mode })) === 'granted';
    } catch {
      // requestPermission without a user gesture rejects: the UI shows Reconnect.
      return false;
    }
  }

  capabilities(): ProviderCapabilities {
    return {
      realTrash: false,
      openInOsApp: false,
      absolutePaths: false,
      watch:
        typeof (globalThis as { FileSystemObserver?: unknown }).FileSystemObserver === 'function',
      // Chrome ships move() on file handles; directory move() is detected per handle in nativeMove().
      nativeMove:
        !this.forceMoveFallback &&
        typeof (FileSystemFileHandle.prototype as MovableHandle).move === 'function',
    };
  }

  // ---- handle resolution ----

  private async rootHandle(rootId: string): Promise<FileSystemDirectoryHandle> {
    const r = (await this.load()).get(rootId);
    if (!r) throw new FsError('NotFound', '', `Unknown root "${rootId}".`);
    if (this.simulatedLocked.has(rootId)) throw new FsError('NotAllowed', '');
    return r.handle;
  }

  private async dirHandle(rootId: string, path: string): Promise<FileSystemDirectoryHandle> {
    let h = await this.rootHandle(rootId);
    try {
      for (const seg of segments(path)) h = await h.getDirectoryHandle(seg);
    } catch (e) {
      throw toFsError(e, path);
    }
    return h;
  }

  private async fileHandle(rootId: string, path: string): Promise<FileSystemFileHandle> {
    const parent = await this.dirHandle(rootId, dirname(path));
    try {
      return await parent.getFileHandle(basename(path));
    } catch (e) {
      throw toFsError(e, path);
    }
  }

  /** The child handle by name, of either kind, or null if missing. */
  private async child(
    dir: FileSystemDirectoryHandle,
    name: string,
    path: string,
  ): Promise<FileSystemHandle | null> {
    try {
      return await dir.getFileHandle(name);
    } catch (e) {
      const n = (e as { name?: string }).name;
      if (n === 'TypeMismatchError') return dir.getDirectoryHandle(name);
      if (n === 'NotFoundError') return null;
      throw toFsError(e, path);
    }
  }

  private async handleAt(rootId: string, path: string): Promise<FileSystemHandle> {
    if (segments(path).length === 0) return this.rootHandle(rootId);
    const h = await this.child(await this.dirHandle(rootId, dirname(path)), basename(path), path);
    if (!h) throw new FsError('NotFound', path);
    return h;
  }

  // ---- reading ----

  async *list(rootId: string, dirPath: string, signal?: AbortSignal): AsyncIterable<Entry> {
    const dir = await this.dirHandle(rootId, dirPath);
    // Pipeline (§9.1): the directory iterator keeps running while file metadata (getFile) resolves in
    // parallel, up to LIST_CONCURRENCY at a time. Entries come out in completion order; the UI sorts.
    const ready: Entry[] = [];
    const pending = new Set<Promise<void>>();
    let done = false;
    let stopped = false; // the consumer left early (navigated away): stop iterating
    let failure: unknown = null;
    let wake: (() => void) | null = null;
    const notify = () => {
      const w = wake;
      wake = null;
      w?.();
    };
    const producer = (async () => {
      try {
        for await (const h of dir.values()) {
          if (signal?.aborted || stopped) break;
          // Chrome's temporary file for a write in progress ("<name>.crswap"): not user data.
          if (h.kind === 'file' && h.name.endsWith(SWAP_SUFFIX)) continue;
          if (h.kind === 'directory') {
            ready.push({ name: h.name, path: join(dirPath, h.name), kind: 'directory' });
            notify();
            continue;
          }
          const p: Promise<void> = this.entryFor(h, join(dirPath, h.name)).then(
            (e) => {
              if (e) ready.push(e);
              pending.delete(p);
              notify();
            },
            (e: unknown) => {
              failure ??= e;
              pending.delete(p);
              notify();
            },
          );
          pending.add(p);
          if (pending.size >= LIST_CONCURRENCY) await Promise.race(pending);
        }
        await Promise.all(pending);
      } catch (e) {
        failure ??= e;
      } finally {
        done = true;
        notify();
      }
    })();
    try {
      for (;;) {
        if (signal?.aborted) throw new FsError('Aborted', dirPath);
        if (failure) throw failure;
        if (ready.length) {
          for (const e of ready.splice(0)) yield e;
          continue;
        }
        if (done) break;
        await new Promise<void>((r) => (wake = r));
      }
      if (failure) throw failure;
    } catch (e) {
      throw toFsError(e, dirPath);
    } finally {
      stopped = true;
      await producer.catch(() => {});
    }
  }

  async *listProgressive(
    rootId: string,
    dirPath: string,
    signal: AbortSignal | undefined,
    onDetail: (path: string, entry: Entry | null) => void,
  ): AsyncIterable<Entry> {
    const dir = await this.dirHandle(rootId, dirPath);
    // Chromium answers getFile() only after the directory iteration has (mostly) run, so waiting for
    // metadata before yielding delays first paint by the whole iteration (~3 s for 10k entries).
    // Names are yielded at once; metadata resolves from a queue the iterator never waits on.
    const ready: Entry[] = [];
    const queue: FileSystemFileHandle[] = [];
    let head = 0;
    let active = 0;
    let iterDone = false;
    let stopped = false;
    let failure: unknown = null;
    let wake: (() => void) | null = null;
    const notify = () => {
      const w = wake;
      wake = null;
      w?.();
    };
    const pump = () => {
      while (active < LIST_CONCURRENCY && head < queue.length && !stopped) {
        const h = queue[head]!;
        queue[head++] = undefined as unknown as FileSystemFileHandle; // let it be collected
        const path = join(dirPath, h.name);
        active++;
        this.entryFor(h, path)
          .then((e) => {
            if (!stopped && !signal?.aborted) onDetail(path, e);
          })
          .catch((e: unknown) => {
            failure ??= e;
          })
          .finally(() => {
            active--;
            pump();
            notify();
          });
      }
    };
    const producer = (async () => {
      try {
        for await (const h of dir.values()) {
          if (signal?.aborted || stopped) break;
          if (h.kind === 'file' && h.name.endsWith(SWAP_SUFFIX)) continue;
          const path = join(dirPath, h.name);
          if (h.kind === 'directory') ready.push({ name: h.name, path, kind: 'directory' });
          else {
            ready.push({ name: h.name, path, kind: 'file' });
            queue.push(h as FileSystemFileHandle);
            pump();
          }
          notify();
        }
      } catch (e) {
        failure ??= e;
      } finally {
        iterDone = true;
        notify();
      }
    })();
    signal?.addEventListener('abort', notify, { once: true });
    try {
      for (;;) {
        if (signal?.aborted) throw new FsError('Aborted', dirPath);
        if (failure) throw failure;
        if (ready.length) {
          for (const e of ready.splice(0)) yield e;
          continue;
        }
        if (iterDone && head >= queue.length && active === 0) break;
        await new Promise<void>((r) => (wake = r));
      }
      if (failure) throw failure;
    } catch (e) {
      throw toFsError(e, dirPath);
    } finally {
      stopped = true;
      signal?.removeEventListener('abort', notify);
      await producer.catch(() => {});
    }
  }

  private async entryFor(h: FileSystemHandle, path: string): Promise<Entry | null> {
    if (h.kind === 'directory') return { name: h.name, path, kind: 'directory' };
    try {
      const f = await (h as FileSystemFileHandle).getFile();
      return {
        name: h.name,
        path,
        kind: 'file',
        size: f.size,
        lastModified: f.lastModified,
        ...(f.type ? { mime: f.type } : {}),
      };
    } catch (e) {
      // Vanished between listing and stat (another app deleted it): skip it.
      if ((e as { name?: string }).name === 'NotFoundError') return null;
      return { name: h.name, path, kind: 'file' };
    }
  }

  async stat(rootId: string, path: string): Promise<Entry> {
    if (segments(path).length === 0) {
      const r = (await this.load()).get(rootId);
      await this.rootHandle(rootId);
      return { name: r?.name ?? '', path: '', kind: 'directory' };
    }
    const e = await this.entryFor(await this.handleAt(rootId, path), path);
    if (!e) throw new FsError('NotFound', path);
    return e;
  }

  async readFile(rootId: string, path: string): Promise<File> {
    const h = await this.fileHandle(rootId, path);
    try {
      return await h.getFile();
    } catch (e) {
      throw toFsError(e, path);
    }
  }

  // ---- writing ----

  async writeFile(
    rootId: string,
    path: string,
    data: Blob | string,
    opts: { overwrite?: boolean } = {},
  ) {
    const name = basename(path);
    if (validateName(name)) throw new FsError('InvalidName', path);
    const parent = await this.dirHandle(rootId, dirname(path));
    const existing = await this.child(parent, name, path);
    if (existing?.kind === 'directory') throw new FsError('TypeMismatch', path);
    if (existing && !opts.overwrite) throw new FsError('Exists', path);
    let fh: FileSystemFileHandle | null = null;
    let w: FileSystemWritableFileStream | null = null;
    try {
      fh = await parent.getFileHandle(name, { create: true });
      w = await fh.createWritable({ keepExistingData: false });
      await w.write(data);
      await w.close();
    } catch (e) {
      // Nothing is committed until close(): abort discards the swap file, and a new empty file is removed.
      await w?.abort().catch(() => {});
      if (!existing && fh) await parent.removeEntry(name).catch(() => {});
      throw toFsError(e, path);
    }
  }

  async createDirectory(rootId: string, path: string): Promise<void> {
    const name = basename(path);
    if (validateName(name)) throw new FsError('InvalidName', path);
    const parent = await this.dirHandle(rootId, dirname(path));
    if (await this.child(parent, name, path)) throw new FsError('Exists', path);
    try {
      await parent.getDirectoryHandle(name, { create: true });
    } catch (e) {
      throw toFsError(e, path);
    }
  }

  async rename(rootId: string, path: string, newName: string): Promise<void> {
    if (segments(path).length === 0)
      throw new FsError('NotAllowed', path, 'A root folder cannot be renamed.');
    if (validateName(newName)) throw new FsError('InvalidName', join(dirname(path), newName));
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
      throw new FsError('Unsupported', path, 'There is no system trash here; use the app trash.');
    if (segments(path).length === 0)
      throw new FsError('NotAllowed', path, 'A root folder cannot be deleted.');
    const parent = await this.dirHandle(rootId, dirname(path));
    try {
      await parent.removeEntry(basename(path), { recursive: true });
    } catch (e) {
      throw toFsError(e, path);
    }
  }

  watch(rootId: string, dirPath: string, onChange: () => void): () => void {
    const Ctor = (globalThis as { FileSystemObserver?: FileSystemObserverCtor }).FileSystemObserver;
    if (!Ctor) return () => {};
    const observer = new Ctor(() => onChange());
    let stopped = false;
    void this.dirHandle(rootId, dirPath)
      .then((h) => (stopped ? undefined : observer.observe(h)))
      .catch(() => {});
    return () => {
      stopped = true;
      observer.disconnect();
    };
  }

  // ---- transfer primitives ----

  private primitives(): TransferPrimitives {
    return {
      stat: (l) => this.stat(l.rootId, l.path),
      children: async (l) => {
        const out: Entry[] = [];
        for await (const e of this.list(l.rootId, l.path)) out.push(e);
        return out;
      },
      mkdir: (l) => this.createDirectory(l.rootId, l.path),
      remove: (l) => this.delete(l.rootId, l.path, { permanent: true }),
      copyFile: (s, d, onChunk, signal) => this.copyFileData(s, d, onChunk, signal),
      nativeMove: (s, destDir, newName, kind) => this.nativeMove(s, destDir, newName, kind),
    };
  }

  /** Streams one file (never reading it whole), atomically: the target is committed only on success. */
  private async copyFileData(s: Loc, d: Loc, onChunk: (n: number) => void, signal?: AbortSignal) {
    const file = await this.readFile(s.rootId, s.path);
    const parent = await this.dirHandle(d.rootId, dirname(d.path));
    const name = basename(d.path);
    const existing = await this.child(parent, name, d.path);
    if (existing?.kind === 'directory') throw new FsError('TypeMismatch', d.path);
    let fh: FileSystemFileHandle | null = null;
    try {
      fh = await parent.getFileHandle(name, { create: true });
      const writable = await fh.createWritable({ keepExistingData: false });
      let written = 0;
      const counter = new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, ctl) {
          written += chunk.byteLength;
          onChunk(written); // may throw: errors the pipe, which aborts the writable
          ctl.enqueue(chunk);
        },
      });
      // pipeTo closes (commits) on success and aborts the writable on any error or signal.
      await file
        .stream()
        .pipeThrough(counter)
        .pipeTo(writable, signal ? { signal } : {});
      if (file.size === 0) onChunk(0);
    } catch (e) {
      if (!existing && fh) await parent.removeEntry(name).catch(() => {});
      if (signal?.aborted) throw new FsError('Aborted', s.path);
      throw toFsError(e, d.path);
    }
  }

  private async nativeMove(
    s: Loc,
    destDir: Loc,
    newName: string,
    kind: 'file' | 'directory',
  ): Promise<boolean> {
    if (!this.capabilities().nativeMove || s.rootId !== destDir.rootId) return false;
    const h = (await this.handleAt(s.rootId, s.path)) as MovableHandle;
    if (h.kind !== kind || typeof h.move !== 'function') return false;
    const dest = await this.dirHandle(destDir.rootId, destDir.path);
    try {
      await h.move(dest, newName);
      return true;
    } catch (e) {
      const n = (e as { name?: string }).name;
      // Directory move (or move outside OPFS) may be unsupported: fall back to copy + delete.
      if (n === 'NotSupportedError' || n === 'InvalidStateError' || n === 'TypeError') return false;
      throw toFsError(e, s.path);
    }
  }
}
