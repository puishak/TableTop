import { describe, it, expect, beforeEach } from 'vitest';
import { MemoryProvider } from '../../src/providers/MemoryProvider';
import { conflictResolver, type AskConflict } from '../../src/ops/conflicts';
import { enqueue, idle, ops } from '../../src/ops/queue';
import { toasts } from '../../src/ops/toasts';
import { duplicateItems, transferItems } from '../../src/ops/copyMove';
import {
  TRASH_DIR,
  TRASH_META,
  deleteTrashed,
  emptyTrash,
  listTrash,
  restoreItem,
  trashItems,
  undoTrash,
} from '../../src/ops/trash';
import { importDropped } from '../../src/ops/importDrop';
import type { Dropped } from '../../src/providers/dropped';
import { isFsError } from '../../src/providers/errors';

let p: MemoryProvider;
let R: string;

async function text(path: string, root = R): Promise<string> {
  return (await p.readFile(root, path)).text();
}
async function exists(path: string, root = R): Promise<boolean> {
  try {
    await p.stat(root, path);
    return true;
  } catch {
    return false;
  }
}
async function names(dir: string): Promise<string[]> {
  const out: string[] = [];
  for await (const e of p.list(R, dir)) out.push(e.name);
  return out.sort();
}
const never: AskConflict = () => Promise.reject(new Error('unexpected conflict'));
const always =
  (choice: 'replace' | 'skip' | 'keepBoth', applyToAll = false): AskConflict =>
  () =>
    Promise.resolve({ choice, applyToAll });
const lastToast = () => toasts.value[toasts.value.length - 1];
const failAfter = (bytes: number) => ({
  onChunk: ({ bytesWritten }: { bytesWritten: number }) => {
    if (bytesWritten >= bytes) throw new Error('disk on fire');
  },
});

beforeEach(async () => {
  p = new MemoryProvider();
  R = p.createRoot('R').id;
  toasts.value = [];
  await p.createDirectory(R, 'a');
  await p.createDirectory(R, 'b');
  await p.writeFile(R, 'a/one.txt', 'one');
  await p.writeFile(R, 'a/big.bin', 'x'.repeat(200_000));
  await p.createDirectory(R, 'a/sub');
  await p.writeFile(R, 'a/sub/deep.txt', 'deep');
});

describe('conflictResolver', () => {
  it('asks per clash, remembers "Apply to all", and cancels on null', async () => {
    const asked: string[] = [];
    const r = conflictResolver((q) => {
      asked.push(q.dest.path);
      return Promise.resolve({ choice: 'skip', applyToAll: asked.length === 2 });
    });
    const q = (path: string) => ({
      src: { rootId: R, path },
      dest: { rootId: R, path },
      kind: 'file' as const,
    });
    await r(q('1'));
    await r(q('2'));
    expect((await r(q('3'))).choice).toBe('skip');
    expect(asked).toEqual(['1', '2']);
    const c = conflictResolver(() => Promise.resolve(null));
    await expect(c(q('x'))).rejects.toSatisfy((e) => isFsError(e, 'Aborted'));
  });
});

describe('operation queue', () => {
  it('runs one at a time, in order, and toasts results and errors', async () => {
    const order: string[] = [];
    const slow = enqueue(
      'A',
      async () => {
        order.push('A start');
        await new Promise((r) => setTimeout(r, 20));
        order.push('A end');
        return 1;
      },
      () => ({ message: 'A done' }),
    );
    const fast = enqueue('B', async () => {
      order.push('B');
      throw new Error('"x.txt" was not found.');
    });
    expect(ops.value.map((o) => o.label)).toEqual(['A', 'B']);
    expect(await slow).toBe(1);
    expect(await fast).toBeUndefined();
    expect(order).toEqual(['A start', 'A end', 'B']);
    expect(toasts.value.map((t) => t.message)).toEqual([
      'A done',
      'B failed: "x.txt" was not found.',
    ]);
    expect(ops.value).toEqual([]);
  });
  it('cancel aborts the running operation', async () => {
    const run = enqueue('Long', async ({ signal }) => {
      await new Promise((r) => setTimeout(r, 30));
      if (signal.aborted) throw new Error('stopped');
      return 'finished';
    });
    ops.value[0]!.cancel();
    expect(await run).toBeUndefined();
    expect(lastToast()?.message).toBe('Long: cancelled.');
  });
});

describe('transferItems (F-4, F-5, F-14)', () => {
  it('copies and moves several items with conflicts', async () => {
    await p.writeFile(R, 'b/one.txt', 'old');
    const items = [
      { rootId: R, path: 'a/one.txt' },
      { rootId: R, path: 'a/sub' },
    ];
    expect(
      await transferItems(p, 'copy', items, { rootId: R, path: 'b' }, always('keepBoth')),
    ).toBe(true);
    expect(await names('b')).toEqual(['one (2).txt', 'one.txt', 'sub']);
    expect(
      await transferItems(p, 'move', items, { rootId: R, path: 'b' }, always('replace', true)),
    ).toBe(true);
    expect(await text('b/one.txt')).toBe('one');
    expect(await names('a')).toEqual(['big.bin']);
    expect(lastToast()?.message).toBe('Moved 2 items.');
  });
  it('failure mid-copy: no partial target, source intact, error toast names the file', async () => {
    p.nativeMoveEnabled = false; // copy then delete, as across roots
    p.faults = failAfter(64 * 1024);
    const ok = await transferItems(
      p,
      'move',
      [{ rootId: R, path: 'a/big.bin' }],
      { rootId: R, path: 'b' },
      never,
    );
    expect(ok).toBe(false);
    expect(await exists('b/big.bin')).toBe(false);
    expect((await text('a/big.bin')).length).toBe(200_000);
    expect(lastToast()?.kind).toBe('error');
    expect(lastToast()?.message).toContain('big.bin');
    expect(
      await transferItems(p, 'copy', [{ rootId: R, path: 'a' }], { rootId: R, path: 'b' }, never),
    ).toBe(false);
    expect(await names('b')).toEqual([]);
  });
  it('Cancel in the conflict dialog rolls back and keeps the source', async () => {
    await p.createDirectory(R, 'b/sub');
    await p.writeFile(R, 'b/sub/deep.txt', 'theirs');
    const ok = await transferItems(
      p,
      'move',
      [{ rootId: R, path: 'a/sub' }],
      { rootId: R, path: 'b' },
      (q) =>
        Promise.resolve(q.kind === 'directory' ? { choice: 'replace', applyToAll: false } : null),
    );
    expect(ok).toBe(false);
    expect(await text('a/sub/deep.txt')).toBe('deep');
    expect(await text('b/sub/deep.txt')).toBe('theirs');
    expect(lastToast()?.message).toContain('cancelled');
  });
});

describe('duplicateItems (F-11)', () => {
  it('creates "name (copy).ext", then "name (copy 2).ext", and folders too', async () => {
    const dir = { rootId: R, path: 'a' };
    const one = await p.stat(R, 'a/one.txt');
    expect(await duplicateItems(p, dir, [one])).toEqual(['a/one (copy).txt']);
    expect(await duplicateItems(p, dir, [one])).toEqual(['a/one (copy 2).txt']);
    expect(await text('a/one (copy 2).txt')).toBe('one');
    const sub = await p.stat(R, 'a/sub');
    expect(await duplicateItems(p, dir, [sub])).toEqual(['a/sub (copy)']);
    expect(await text('a/sub (copy)/deep.txt')).toBe('deep');
  });
});

describe('app trash (F-8, F-9)', () => {
  it('trashes with metadata, lists, and undo restores', async () => {
    const b = await trashItems(p, R, ['a/one.txt', 'a/sub']);
    expect(await names('a')).toEqual(['big.bin']);
    const meta = JSON.parse(await text(`${TRASH_DIR}/${b.batch}/${TRASH_META}`));
    expect(meta.items.map((i: { originalPath: string }) => i.originalPath)).toEqual([
      'a/one.txt',
      'a/sub',
    ]);
    const listed = await listTrash(p, R);
    expect(listed.map((i) => i.originalPath).sort()).toEqual(['a/one.txt', 'a/sub']);
    expect(await undoTrash(p, b, never)).toEqual(['a/one.txt', 'a/sub']);
    expect(await text('a/sub/deep.txt')).toBe('deep');
    expect(await listTrash(p, R)).toEqual([]);
    expect(await names(TRASH_DIR)).toEqual([]);
  });
  it('restore recreates a missing parent and asks on a clash', async () => {
    await trashItems(p, R, ['a/sub/deep.txt']);
    await p.delete(R, 'a/sub', { permanent: true });
    const [item] = await listTrash(p, R);
    expect(await restoreItem(p, item!, never)).toBe('a/sub/deep.txt');
    await trashItems(p, R, ['a/one.txt']);
    await p.writeFile(R, 'a/one.txt', 'new one');
    const [again] = await listTrash(p, R);
    expect(await restoreItem(p, again!, always('keepBoth'))).toBe('a/one.txt');
    expect(await names('a')).toEqual(['big.bin', 'one (2).txt', 'one.txt', 'sub']);
    await trashItems(p, R, ['a/one.txt']);
    const [skipped] = await listTrash(p, R);
    await p.writeFile(R, 'a/one.txt', 'newer');
    expect(await restoreItem(p, skipped!, always('skip'))).toBeNull();
    expect((await listTrash(p, R)).length).toBe(1);
  });
  it('same-named items from different folders stay apart', async () => {
    await p.writeFile(R, 'b/one.txt', 'b one');
    const batch = await trashItems(p, R, ['a/one.txt', 'b/one.txt']);
    expect(batch.items.map((i) => i.name)).toEqual(['one.txt', 'one (2).txt']);
    await undoTrash(p, batch, never);
    expect(await text('a/one.txt')).toBe('one');
    expect(await text('b/one.txt')).toBe('b one');
  });
  it('delete permanently and empty trash', async () => {
    await trashItems(p, R, ['a/one.txt']);
    await trashItems(p, R, ['a/sub']);
    const items = await listTrash(p, R);
    await deleteTrashed(
      p,
      items.find((i) => i.name === 'one.txt')!,
    );
    expect((await listTrash(p, R)).map((i) => i.name)).toEqual(['sub']);
    await emptyTrash(p, R);
    expect(await exists(TRASH_DIR)).toBe(false);
    await emptyTrash(p, R); // no trash: fine
  });
  it('failure while trashing a folder leaves it in place and no batch behind', async () => {
    p.nativeMoveEnabled = false;
    await p.writeFile(R, 'a/sub/big.bin', 'y'.repeat(200_000));
    p.faults = failAfter(64 * 1024);
    await expect(trashItems(p, R, ['a/sub'])).rejects.toThrow('disk on fire');
    expect(await text('a/sub/deep.txt')).toBe('deep');
    expect((await text('a/sub/big.bin')).length).toBe(200_000);
    expect(await names(TRASH_DIR)).toEqual([]);
  });
  it('refuses to trash the trash', async () => {
    await trashItems(p, R, ['a/one.txt']);
    await expect(trashItems(p, R, [TRASH_DIR])).rejects.toSatisfy((e) =>
      isFsError(e, 'NotAllowed'),
    );
  });
});

describe('importDropped (F-6)', () => {
  const file = (name: string, body: string): Dropped => ({
    kind: 'file',
    name,
    file: () => Promise.resolve(new File([body], name)),
  });
  const dir = (name: string, kids: Dropped[]): Dropped => ({
    kind: 'directory',
    name,
    children: () => Promise.resolve(kids),
  });
  it('copies files and folders; a folder clash merges under Replace', async () => {
    const ok = await importDropped(
      p,
      [file('new.txt', 'n'), dir('sub', [file('deep.txt', 'mine'), file('extra.txt', 'e')])],
      { rootId: R, path: 'a' },
      always('replace'),
    );
    expect(ok).toBe(true);
    expect(await text('a/new.txt')).toBe('n');
    expect(await text('a/sub/deep.txt')).toBe('mine');
    expect(await text('a/sub/extra.txt')).toBe('e');
  });
  it('failure removes everything the import created', async () => {
    const bad: Dropped = {
      kind: 'file',
      name: 'bad.txt',
      file: () => Promise.reject(new Error('unreadable')),
    };
    const ok = await importDropped(
      p,
      [file('first.txt', '1'), dir('newdir', [file('x.txt', 'x'), bad])],
      { rootId: R, path: 'b' },
      never,
    );
    expect(ok).toBe(false);
    expect(await names('b')).toEqual([]);
    expect(lastToast()?.message).toContain('unreadable');
    await idle();
  });
});

describe('folderSize (B-14)', () => {
  it('totals files, folders and bytes recursively', async () => {
    const { folderSize } = await import('../../src/ops/folderSize');
    const t = await folderSize(p, R, 'a', new AbortController().signal);
    expect(t).toEqual({ bytes: 3 + 200_000 + 4, files: 3, folders: 1 });
  });
  it('is cancellable', async () => {
    const { folderSize } = await import('../../src/ops/folderSize');
    const ac = new AbortController();
    ac.abort();
    await expect(folderSize(p, R, '', ac.signal)).rejects.toSatisfy((e) => isFsError(e, 'Aborted'));
  });
});

describe('trash listing ignores metadata temporaries', () => {
  it('skips "<meta>.crswap" files that Chrome creates while writing', async () => {
    const b = await trashItems(p, R, ['a/one.txt']);
    await p.writeFile(R, `${TRASH_DIR}/${b.batch}/${TRASH_META}.crswap`, '');
    expect((await listTrash(p, R)).map((i) => i.name)).toEqual(['one.txt']);
  });
});
