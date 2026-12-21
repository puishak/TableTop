// Copy/move engine shared by every provider (spec §2.4, F-7, F-14).
//
// Integrity rules (CLAUDE.md rule 2):
//  - A move copies first, and deletes the source only after the whole copy succeeded.
//  - On failure or cancel, everything this operation created is removed again. Primitives must make a
//    single file copy atomic: either the target is committed, or no new file is left (and a replaced
//    target keeps its old content).
//  - A folder clashing with a folder under "replace" is merged: never delete the existing destination.
import { FsError, toFsError } from './errors';
import type { ConflictChoice, ConflictOpts, Entry, FaultHooks, Loc, ProgressCb } from './types';
import { basename, dirname, isWithin, join } from '../lib/paths';
import { uniqueName } from '../lib/conflictNames';

export interface TransferPrimitives {
  /** Throws FsError('NotFound') when missing. */
  stat(loc: Loc): Promise<Entry>;
  /** Children of a directory. */
  children(loc: Loc): Promise<Entry[]>;
  mkdir(loc: Loc): Promise<void>;
  /**
   * Copies one file's bytes to `dest` (its parent exists). Must be atomic: on error nothing new is left at
   * `dest`, and an existing `dest` keeps its old content. `onChunk(n)` is called with the bytes written so
   * far; it may throw to abort the copy.
   */
  copyFile(
    src: Loc,
    dest: Loc,
    onChunk: (bytesWritten: number) => void,
    signal?: AbortSignal,
  ): Promise<void>;
  /** Recursive delete. */
  remove(loc: Loc): Promise<void>;
  /** Native same-root move/rename. Resolves false when unsupported for this entry (caller falls back). */
  nativeMove?(
    src: Loc,
    destDir: Loc,
    newName: string,
    kind: 'file' | 'directory',
  ): Promise<boolean>;
}

export interface TransferArgs {
  mode: 'copy' | 'move';
  src: Loc;
  destDir: Loc;
  opts: ConflictOpts;
  progress?: ProgressCb;
  signal?: AbortSignal;
  faults?: FaultHooks;
}

type Resolution =
  | { action: 'create'; name: string }
  | { action: 'overwrite'; name: string }
  | { action: 'merge'; name: string }
  | { action: 'skip' };

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export async function transfer(p: TransferPrimitives, a: TransferArgs): Promise<void> {
  const { mode, src, destDir, opts, progress, signal, faults } = a;
  if (src.path === '')
    throw new FsError('NotAllowed', src.path, 'A root folder cannot be copied or moved.');
  const srcEntry = await p.stat(src);
  const destEntry = await p.stat(destDir);
  if (destEntry.kind !== 'directory') throw new FsError('TypeMismatch', destDir.path);
  const sameRoot = src.rootId === destDir.rootId;
  if (sameRoot && srcEntry.kind === 'directory' && isWithin(destDir.path, src.path)) {
    throw new FsError('NotAllowed', src.path, `"${srcEntry.name}" cannot be put inside itself.`);
  }
  // Moving into the folder it is already in: nothing to do.
  if (mode === 'move' && sameRoot && dirname(src.path) === destDir.path) return;

  const checkAbort = (path: string) => {
    if (signal?.aborted) throw new FsError('Aborted', path);
  };

  // Totals for progress.
  let bytesTotal = 0;
  let itemsTotal = 0;
  const count = async (loc: Loc, e: Entry): Promise<void> => {
    checkAbort(loc.path);
    itemsTotal++;
    if (e.kind === 'file') bytesTotal += e.size ?? 0;
    else
      for (const c of await p.children(loc)) await count({ rootId: loc.rootId, path: c.path }, c);
  };
  await count(src, srcEntry);

  let bytesDone = 0;
  let itemsDone = 0;
  const report = (currentPath: string) =>
    progress?.({ bytesDone, bytesTotal, currentPath, itemsDone, itemsTotal });

  let applyAll: ConflictChoice | null = null;
  const created: Loc[] = []; // top-most entries this operation created (removed on failure)
  const skipped: string[] = []; // source paths left behind (a move must keep them)

  const resolve = async (
    s: Loc,
    kind: Entry['kind'],
    dir: Loc,
    name: string,
  ): Promise<Resolution> => {
    const existing = (await p.children(dir)).find((c) => sameName(c.name, name));
    if (!existing) return { action: 'create', name };
    let choice = applyAll;
    if (!choice) {
      const r = await opts.onConflict({
        src: s,
        dest: { rootId: dir.rootId, path: join(dir.path, existing.name) },
        kind,
      });
      choice = r.choice;
      if (r.applyToAll) applyAll = r.choice;
    }
    checkAbort(s.path);
    if (choice === 'skip') return { action: 'skip' };
    if (choice === 'replace' && existing.kind === kind) {
      return { action: kind === 'directory' ? 'merge' : 'overwrite', name: existing.name };
    }
    // keepBoth, or "replace" across kinds (a file can't replace a folder without deleting it): keep both.
    const taken = (await p.children(dir)).map((c) => c.name);
    return { action: 'create', name: uniqueName(name, taken, kind === 'directory') };
  };

  const copyOne = async (s: Loc, e: Entry, dir: Loc, insideCreated: boolean, topLevel: boolean) => {
    checkAbort(s.path);
    const res = insideCreated
      ? ({ action: 'create', name: e.name } as const)
      : await resolve(s, e.kind, dir, e.name);
    if (res.action === 'skip') {
      skipped.push(s.path);
      itemsDone++;
      report(s.path);
      return;
    }
    const dest: Loc = { rootId: dir.rootId, path: join(dir.path, res.name) };

    if (e.kind === 'file') {
      // Fast path: a single file moved within a root to a free name. move() is atomic, so integrity holds.
      if (topLevel && mode === 'move' && sameRoot && res.action === 'create' && p.nativeMove) {
        if (await p.nativeMove(s, dir, res.name, 'file')) {
          bytesDone += e.size ?? 0;
          itemsDone++;
          report(s.path);
          return 'moved' as const;
        }
      }
      const base = bytesDone;
      await p.copyFile(
        s,
        dest,
        (n) => {
          checkAbort(s.path);
          faults?.onChunk?.({ srcPath: s.path, destPath: dest.path, bytesWritten: n });
          bytesDone = base + n;
          report(s.path);
        },
        signal,
      );
      bytesDone = base + (e.size ?? 0);
      if (res.action === 'create' && !insideCreated) created.push(dest);
    } else {
      if (res.action === 'create') {
        await p.mkdir(dest);
        if (!insideCreated) created.push(dest);
      }
      const nowInsideCreated = insideCreated || res.action === 'create';
      for (const c of await p.children(s)) {
        await copyOne({ rootId: s.rootId, path: c.path }, c, dest, nowInsideCreated, false);
      }
    }
    itemsDone++;
    report(s.path);
    return 'copied' as const;
  };

  let outcome: 'moved' | 'copied' | undefined;
  try {
    outcome = await copyOne(src, srcEntry, destDir, false, true);
  } catch (err) {
    // Roll back: remove what this operation created, newest first. The source is untouched.
    for (const loc of created.reverse()) {
      try {
        await p.remove(loc);
      } catch {
        /* best effort; the original error is what matters */
      }
    }
    throw toFsError(err, src.path);
  }

  if (mode === 'move' && outcome === 'copied') {
    // The copy fully succeeded: now delete the source, except anything the user chose to skip.
    await removeTransferred(p, src, srcEntry, skipped);
  }
}

const hasSkippedWithin = (path: string, skipped: string[]) =>
  skipped.some((s) => isWithin(s, path));

async function removeTransferred(p: TransferPrimitives, loc: Loc, e: Entry, skipped: string[]) {
  if (!hasSkippedWithin(loc.path, skipped)) {
    await p.remove(loc);
    return;
  }
  if (e.kind === 'file') return; // this file was skipped
  for (const c of await p.children(loc)) {
    await removeTransferred(p, { rootId: loc.rootId, path: c.path }, c, skipped);
  }
}

/**
 * Rename within the same folder. Uses native move when available; otherwise copy, then delete (through a
 * temporary name when only the letter case changes, which is a no-op clash on case-insensitive disks).
 */
export async function renameEntry(p: TransferPrimitives, loc: Loc, newName: string): Promise<void> {
  const e = await p.stat(loc);
  const parent: Loc = { rootId: loc.rootId, path: dirname(loc.path) };
  if (newName === e.name) return;
  const siblings = await p.children(parent);
  const caseOnly = sameName(newName, e.name);
  if (!caseOnly && siblings.some((s) => sameName(s.name, newName))) {
    throw new FsError('Exists', join(parent.path, newName));
  }
  if (p.nativeMove && (await p.nativeMove(loc, parent, newName, e.kind))) return;

  const copyTo = async (from: Loc, fromEntry: Entry, name: string) => {
    const dest: Loc = { rootId: loc.rootId, path: join(parent.path, name) };
    await copyTree(p, from, fromEntry, dest);
    await p.remove(from);
    return dest;
  };
  if (caseOnly) {
    const tmpName = uniqueName(
      `${newName}.renaming`,
      siblings.map((s) => s.name),
      e.kind === 'directory',
    );
    const tmp = await copyTo(loc, e, tmpName);
    await copyTo(tmp, await p.stat(tmp), newName);
  } else {
    await copyTo(loc, e, newName);
  }
}

/** Copies `src` to exactly `dest` (which must not exist), rolling back on failure. */
async function copyTree(p: TransferPrimitives, src: Loc, e: Entry, dest: Loc) {
  try {
    if (e.kind === 'file') {
      await p.copyFile(src, dest, () => {});
      return;
    }
    await p.mkdir(dest);
    for (const c of await p.children(src)) {
      await copyTree(p, { rootId: src.rootId, path: c.path }, c, {
        rootId: dest.rootId,
        path: join(dest.path, basename(c.path)),
      });
    }
  } catch (err) {
    if (e.kind === 'directory') {
      try {
        await p.remove(dest);
      } catch {
        /* best effort */
      }
    }
    throw err;
  }
}
