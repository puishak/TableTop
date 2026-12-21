// F-8/F-9: the app trash. Deleted items move to <root>/.local-explorer-trash/<timestamp>/, next to a
// metadata file recording each item's original path. Moves go through provider.move, so a failed trash
// move leaves the item where it was (F-14).
import type { EntryKind, FileSystemProvider, Loc } from '../providers/types';
import { FsError, isFsError } from '../providers/errors';
import { basename, dirname, join, segments } from '../lib/paths';
import { uniqueName } from '../lib/conflictNames';
import { TRASH_DIR } from '../state/sorting';
import { conflictResolver, type AskConflict } from './conflicts';

export { TRASH_DIR };
export const TRASH_META = '.trashinfo.json';

export interface TrashMetaItem {
  /** Name inside the batch folder. */
  name: string;
  originalPath: string;
  kind: EntryKind;
}
export interface TrashMeta {
  version: 1;
  deletedAt: number;
  items: TrashMetaItem[];
}
export interface TrashBatch {
  rootId: string;
  batch: string;
  items: TrashMetaItem[];
}
export interface TrashedItem extends TrashMetaItem {
  rootId: string;
  batch: string;
  /** Path of the item inside the trash. */
  path: string;
  deletedAt: number;
  size?: number;
}

const keepBoth = () => Promise.resolve({ choice: 'keepBoth' as const, applyToAll: false });

export function isInTrash(path: string): boolean {
  return path === TRASH_DIR || path.startsWith(`${TRASH_DIR}/`);
}

function stamp(now: Date): string {
  return now.toISOString().replace(/[:.]/g, '-');
}

async function ensureDir(p: FileSystemProvider, rootId: string, path: string): Promise<void> {
  try {
    await p.createDirectory(rootId, path);
  } catch (e) {
    if (!isFsError(e, 'Exists')) throw e;
    if ((await p.stat(rootId, path)).kind !== 'directory') throw e;
  }
}

/** Creates `path` and any missing parents. */
export async function mkdirp(p: FileSystemProvider, rootId: string, path: string): Promise<void> {
  let cur = '';
  for (const s of segments(path)) {
    cur = join(cur, s);
    await ensureDir(p, rootId, cur);
  }
}

async function childNames(p: FileSystemProvider, rootId: string, dir: string): Promise<string[]> {
  const out: string[] = [];
  for await (const e of p.list(rootId, dir)) out.push(e.name);
  return out;
}

async function readMeta(
  p: FileSystemProvider,
  rootId: string,
  batchDir: string,
): Promise<TrashMeta | null> {
  try {
    const f = await p.readFile(rootId, join(batchDir, TRASH_META));
    const m = JSON.parse(await f.text()) as TrashMeta;
    return Array.isArray(m.items) ? m : null;
  } catch {
    return null;
  }
}

/** Moves `paths` (in one root) into a new trash batch. Items moved before a failure stay trashed. */
export async function trashItems(
  p: FileSystemProvider,
  rootId: string,
  paths: string[],
  signal?: AbortSignal,
): Promise<TrashBatch> {
  await ensureDir(p, rootId, TRASH_DIR);
  const existing = await childNames(p, rootId, TRASH_DIR);
  const batch = uniqueName(stamp(new Date()), existing, true);
  const bdir = join(TRASH_DIR, batch);
  await p.createDirectory(rootId, bdir);
  const meta: TrashMeta = { version: 1, deletedAt: Date.now(), items: [] };
  try {
    for (const path of paths) {
      if (signal?.aborted) throw new FsError('Aborted', path);
      if (isInTrash(path))
        throw new FsError('NotAllowed', path, `"${path}" is already in the trash.`);
      const e = await p.stat(rootId, path);
      const name = uniqueName(
        e.name,
        meta.items.map((i) => i.name),
        e.kind === 'directory',
      );
      await p.move(
        { rootId, path },
        { rootId, path: bdir },
        { onConflict: keepBoth },
        undefined,
        signal,
      );
      meta.items.push({ name, originalPath: path, kind: e.kind });
    }
  } finally {
    if (meta.items.length)
      await p.writeFile(rootId, join(bdir, TRASH_META), JSON.stringify(meta), { overwrite: true });
    else await p.delete(rootId, bdir, { permanent: true }).catch(() => {});
  }
  return { rootId, batch, items: meta.items };
}

/** Everything in a root's trash, newest first. */
export async function listTrash(p: FileSystemProvider, rootId: string): Promise<TrashedItem[]> {
  let batches: string[];
  try {
    batches = await childNames(p, rootId, TRASH_DIR);
  } catch (e) {
    if (isFsError(e, 'NotFound')) return [];
    throw e;
  }
  const out: TrashedItem[] = [];
  for (const batch of batches) {
    const bdir = join(TRASH_DIR, batch);
    let kids;
    try {
      kids = [];
      for await (const e of p.list(rootId, bdir)) kids.push(e);
    } catch {
      continue; // a stray file in the trash folder
    }
    const meta = await readMeta(p, rootId, bdir);
    for (const k of kids) {
      // The metadata file, and Chrome's temporary "<name>.crswap" while it is being written.
      if (k.name.startsWith(TRASH_META)) continue;
      const m = meta?.items.find((i) => i.name === k.name);
      out.push({
        rootId,
        batch,
        name: k.name,
        kind: k.kind,
        originalPath: m?.originalPath ?? k.name,
        path: k.path,
        deletedAt: meta?.deletedAt ?? k.lastModified ?? 0,
        size: k.size,
      });
    }
  }
  return out.sort((a, b) => b.deletedAt - a.deletedAt || a.name.localeCompare(b.name));
}

/** Drops `name` from its batch's metadata; removes the batch folder once nothing is left in it. */
async function forget(p: FileSystemProvider, rootId: string, batch: string, name: string) {
  const bdir = join(TRASH_DIR, batch);
  const left = (await childNames(p, rootId, bdir)).filter((n) => !n.startsWith(TRASH_META));
  if (left.length === 0) {
    await p.delete(rootId, bdir, { permanent: true });
    return;
  }
  const meta = await readMeta(p, rootId, bdir);
  if (meta) {
    meta.items = meta.items.filter((i) => i.name !== name);
    await p.writeFile(rootId, join(bdir, TRASH_META), JSON.stringify(meta), { overwrite: true });
  }
}

async function exists(p: FileSystemProvider, loc: Loc): Promise<boolean> {
  try {
    await p.stat(loc.rootId, loc.path);
    return true;
  } catch (e) {
    if (isFsError(e, 'NotFound')) return false;
    throw e;
  }
}

/**
 * Moves a trashed item back to its original folder (recreated if needed). A clash asks `ask` (F-7).
 * Resolves with the restored path, or null when the user chose Skip.
 */
export async function restoreItem(
  p: FileSystemProvider,
  item: Pick<TrashedItem, 'rootId' | 'batch' | 'name' | 'originalPath'>,
  ask: AskConflict | ReturnType<typeof conflictResolver>,
): Promise<string | null> {
  const { rootId, batch } = item;
  const bdir = join(TRASH_DIR, batch);
  const parent = dirname(item.originalPath);
  const want = basename(item.originalPath);
  await mkdirp(p, rootId, parent);
  let name = item.name;
  if (name !== want) {
    try {
      await p.rename(rootId, join(bdir, name), want);
      name = want;
    } catch (e) {
      if (!isFsError(e, 'Exists')) throw e;
    }
  }
  const src = { rootId, path: join(bdir, name) };
  const onConflict = asResolver(ask);
  await p.move(src, { rootId, path: parent }, { onConflict });
  if (await exists(p, src)) return null; // skipped
  await forget(p, rootId, batch, name);
  return join(parent, name);
}

/** Accepts a plain AskConflict or a resolver made by conflictResolver (shared "Apply to all"). */
const resolvers = new WeakSet<object>();
function asResolver(ask: AskConflict | ReturnType<typeof conflictResolver>) {
  return resolvers.has(ask)
    ? (ask as ReturnType<typeof conflictResolver>)
    : conflictResolver(ask as AskConflict);
}
/** A resolver shared by several restores (undo of a whole batch). */
export function sharedResolver(ask: AskConflict): ReturnType<typeof conflictResolver> {
  const r = conflictResolver(ask);
  resolvers.add(r);
  return r;
}

/** Undo of a trash batch (F-8): restores every item of the batch. */
export async function undoTrash(
  p: FileSystemProvider,
  b: TrashBatch,
  ask: AskConflict,
): Promise<string[]> {
  const r = sharedResolver(ask);
  const out: string[] = [];
  for (const i of b.items) {
    const path = await restoreItem(p, { rootId: b.rootId, batch: b.batch, ...i }, r);
    if (path) out.push(path);
  }
  return out;
}

/** F-9 "Delete permanently" for one trashed item. */
export async function deleteTrashed(
  p: FileSystemProvider,
  item: Pick<TrashedItem, 'rootId' | 'batch' | 'name' | 'path'>,
): Promise<void> {
  await p.delete(item.rootId, item.path, { permanent: true });
  await forget(p, item.rootId, item.batch, item.name);
}

/** F-9 "Empty trash". */
export async function emptyTrash(p: FileSystemProvider, rootId: string): Promise<void> {
  try {
    await p.delete(rootId, TRASH_DIR, { permanent: true });
  } catch (e) {
    if (!isFsError(e, 'NotFound')) throw e;
  }
}
