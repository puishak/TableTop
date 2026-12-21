// Provider contract suite (spec §10.1). Framework-agnostic: callers pass describe/it/expect/beforeEach
// (Vitest for MemoryProvider; tests/contract/miniRunner.ts on the OPFS harness for FsAccessProvider).
// Only a small matcher subset is used, so the mini runner can implement it.
import type {
  ConflictChoice,
  Entry,
  FaultHooks,
  FileSystemProvider,
  Loc,
} from '../../src/providers/types';
import { FsError } from '../../src/providers/errors';

export interface Matchers {
  toBe(v: unknown): void;
  toEqual(v: unknown): void;
  toBeTruthy(): void;
  toBeFalsy(): void;
  toContain(v: unknown): void;
  toHaveLength(n: number): void;
  toBeGreaterThan(n: number): void;
  not: { toBe(v: unknown): void; toContain(v: unknown): void };
}

export interface ContractApi {
  describe(name: string, fn: () => void): void;
  it(name: string, fn: () => Promise<void> | void): void;
  expect(v: unknown): Matchers;
  beforeEach(fn: () => Promise<void> | void): void;
}

export interface ContractEnv {
  provider: FileSystemProvider;
  rootA: string;
  rootB: string;
  /** Install (or clear with null) the provider's fault hooks. */
  setFaults(hooks: FaultHooks | null): void;
}

export function defineProviderContract(t: ContractApi, makeEnv: () => Promise<ContractEnv>): void {
  const { describe, it, expect, beforeEach } = t;
  let env: ContractEnv;
  let p: FileSystemProvider;
  let A: string;
  let B: string;

  beforeEach(async () => {
    env = await makeEnv();
    p = env.provider;
    A = env.rootA;
    B = env.rootB;
  });

  const loc = (rootId: string, path: string): Loc => ({ rootId, path });
  const names = async (rootId: string, dir: string) => {
    const out: string[] = [];
    for await (const e of p.list(rootId, dir)) out.push(e.name);
    return out.sort();
  };
  const text = async (rootId: string, path: string) => (await p.readFile(rootId, path)).text();
  const exists = async (rootId: string, path: string) => {
    try {
      await p.stat(rootId, path);
      return true;
    } catch (e) {
      if (e instanceof FsError && e.code === 'NotFound') return false;
      throw e;
    }
  };
  const errCode = async (fn: () => Promise<unknown>): Promise<string> => {
    try {
      await fn();
    } catch (e) {
      return e instanceof FsError ? e.code : `non-FsError:${(e as Error)?.name}`;
    }
    return 'no-error';
  };
  const choose = (choice: ConflictChoice, applyToAll = false) => {
    const calls: { src: Loc; dest: Loc; kind: string }[] = [];
    return {
      calls,
      opts: {
        onConflict: async (c: { src: Loc; dest: Loc; kind: Entry['kind'] }) => {
          calls.push(c);
          return { choice, applyToAll };
        },
      },
    };
  };
  const noConflict = {
    onConflict: async (): Promise<{ choice: ConflictChoice; applyToAll: boolean }> => {
      throw new Error('unexpected conflict');
    },
  };
  /** A file larger than one copy chunk, so failures can happen mid-file. */
  const big = (n = 300_000) => 'x'.repeat(n);
  const seedTree = async (rootId: string) => {
    await p.createDirectory(rootId, 'dir');
    await p.createDirectory(rootId, 'dir/sub');
    await p.writeFile(rootId, 'dir/a.txt', 'A');
    await p.writeFile(rootId, 'dir/sub/b.txt', 'B');
    await p.writeFile(rootId, 'dir/big.bin', big());
  };

  describe('roots', () => {
    it('lists the test roots', async () => {
      const ids = (await p.listRoots()).map((r) => r.id);
      expect(ids).toContain(A);
      expect(ids).toContain(B);
    });
    it('grants permission on the test roots', async () => {
      expect(await p.ensurePermission(A, 'readwrite')).toBe(true);
    });
    it('reports capabilities', async () => {
      const c = p.capabilities();
      expect(typeof c.nativeMove).toBe('boolean');
      expect(c.absolutePaths).toBe(false);
    });
  });

  describe('list and stat', () => {
    it('lists an empty root', async () => {
      expect(await names(A, '')).toEqual([]);
    });
    it('lists files and folders with metadata', async () => {
      await p.createDirectory(A, 'photos');
      await p.writeFile(A, 'a.txt', 'hello');
      const entries: Entry[] = [];
      for await (const e of p.list(A, '')) entries.push(e);
      entries.sort((x, y) => x.name.localeCompare(y.name));
      expect(entries).toHaveLength(2);
      expect(entries[0]!.name).toBe('a.txt');
      expect(entries[0]!.path).toBe('a.txt');
      expect(entries[0]!.kind).toBe('file');
      expect(entries[0]!.size).toBe(5);
      expect(typeof entries[0]!.lastModified).toBe('number');
      expect(entries[1]!.kind).toBe('directory');
      expect(entries[1]!.path).toBe('photos');
    });
    it('lists nested folders with full relative paths', async () => {
      await seedTree(A);
      expect(await names(A, 'dir')).toEqual(['a.txt', 'big.bin', 'sub']);
      const e = await p.stat(A, 'dir/sub/b.txt');
      expect(e.path).toBe('dir/sub/b.txt');
      expect(e.size).toBe(1);
    });
    it('stats the root as a directory', async () => {
      expect((await p.stat(A, '')).kind).toBe('directory');
    });
    it('throws NotFound for missing paths', async () => {
      expect(await errCode(() => p.stat(A, 'nope'))).toBe('NotFound');
      expect(await errCode(() => p.readFile(A, 'nope.txt'))).toBe('NotFound');
      expect(
        await errCode(async () => {
          for await (const _ of p.list(A, 'nope')) void _;
        }),
      ).toBe('NotFound');
    });
    it('throws TypeMismatch when listing a file', async () => {
      await p.writeFile(A, 'f.txt', 'x');
      expect(
        await errCode(async () => {
          for await (const _ of p.list(A, 'f.txt')) void _;
        }),
      ).toBe('TypeMismatch');
    });
    it('stops listing when aborted', async () => {
      for (let i = 0; i < 20; i++) await p.writeFile(A, `f${i}.txt`, '');
      const ac = new AbortController();
      let n = 0;
      const code = await errCode(async () => {
        for await (const _ of p.list(A, '', ac.signal)) {
          void _;
          n++;
          ac.abort();
        }
      });
      expect(code).toBe('Aborted');
      expect(n).toBe(1);
    });
    // §9.1: optional fast first paint. Names come first; metadata arrives through onDetail before the
    // iteration ends. The result after details matches list().
    it('listProgressive (if offered) ends with the same entries and metadata as list()', async () => {
      if (!p.listProgressive) return;
      await seedTree(A);
      await p.writeFile(A, 'dir/c.txt', 'abc');
      const full: Entry[] = [];
      for await (const e of p.list(A, 'dir')) full.push(e);
      const got = new Map<string, Entry>();
      let ended = false;
      for await (const e of p.listProgressive(A, 'dir', undefined, (path, d) => {
        expect(ended).toBe(false);
        if (d) got.set(path, d);
        else got.delete(path);
      })) {
        expect(e.path).toBe(`dir/${e.name}`);
        if (!got.has(e.path)) got.set(e.path, e);
      }
      ended = true;
      const key = (e: Entry) => `${e.path}|${e.kind}|${e.size ?? ''}|${e.lastModified ?? ''}`;
      expect([...got.values()].map(key).sort()).toEqual(full.map(key).sort());
      expect(got.get('dir/c.txt')!.size).toBe(3);
    });
    it('listProgressive (if offered) throws NotFound and stops when aborted', async () => {
      if (!p.listProgressive) return;
      const lp = p.listProgressive.bind(p);
      expect(
        await errCode(async () => {
          for await (const _ of lp(A, 'nope', undefined, () => {})) void _;
        }),
      ).toBe('NotFound');
      for (let i = 0; i < 20; i++) await p.writeFile(A, `f${i}.txt`, '');
      const ac = new AbortController();
      let n = 0;
      const code = await errCode(async () => {
        for await (const _ of lp(A, '', ac.signal, () => {})) {
          void _;
          n++;
          ac.abort();
        }
      });
      expect(code).toBe('Aborted');
      expect(n).toBe(1);
    });
  });

  describe('read and write', () => {
    it('writes and reads strings and blobs', async () => {
      await p.writeFile(A, 'a.txt', 'héllo');
      expect(await text(A, 'a.txt')).toBe('héllo');
      await p.writeFile(A, 'b.bin', new Blob([new Uint8Array([1, 2, 3])]));
      const f = await p.readFile(A, 'b.bin');
      expect(f.size).toBe(3);
      expect(f.name).toBe('b.bin');
    });
    it('refuses to overwrite unless asked', async () => {
      await p.writeFile(A, 'a.txt', 'one');
      expect(await errCode(() => p.writeFile(A, 'a.txt', 'two'))).toBe('Exists');
      await p.writeFile(A, 'a.txt', 'two', { overwrite: true });
      expect(await text(A, 'a.txt')).toBe('two');
    });
    it('overwrites with shorter content without leftovers', async () => {
      await p.writeFile(A, 'a.txt', 'long content');
      await p.writeFile(A, 'a.txt', 'x', { overwrite: true });
      expect(await text(A, 'a.txt')).toBe('x');
    });
    it('needs the parent folder to exist', async () => {
      expect(await errCode(() => p.writeFile(A, 'missing/a.txt', 'x'))).toBe('NotFound');
    });
    it('refuses to write over a folder', async () => {
      await p.createDirectory(A, 'd');
      expect(await errCode(() => p.writeFile(A, 'd', 'x', { overwrite: true }))).toBe(
        'TypeMismatch',
      );
    });
    it('updates lastModified on write', async () => {
      await p.writeFile(A, 'a.txt', 'one');
      const before = (await p.stat(A, 'a.txt')).lastModified ?? 0;
      await new Promise((r) => setTimeout(r, 20));
      await p.writeFile(A, 'a.txt', 'two', { overwrite: true });
      expect((await p.stat(A, 'a.txt')).lastModified ?? 0).toBeGreaterThan(before);
    });
  });

  describe('createDirectory', () => {
    it('creates a folder', async () => {
      await p.createDirectory(A, 'new');
      expect((await p.stat(A, 'new')).kind).toBe('directory');
    });
    it('rejects an existing name', async () => {
      await p.createDirectory(A, 'new');
      expect(await errCode(() => p.createDirectory(A, 'new'))).toBe('Exists');
      await p.writeFile(A, 'f', 'x');
      expect(await errCode(() => p.createDirectory(A, 'f'))).toBe('Exists');
    });
    it('needs the parent folder to exist', async () => {
      expect(await errCode(() => p.createDirectory(A, 'x/y'))).toBe('NotFound');
    });
  });

  describe('rename', () => {
    it('renames a file', async () => {
      await p.writeFile(A, 'a.txt', 'A');
      await p.rename(A, 'a.txt', 'b.txt');
      expect(await names(A, '')).toEqual(['b.txt']);
      expect(await text(A, 'b.txt')).toBe('A');
    });
    it('renames a folder with its contents', async () => {
      await seedTree(A);
      await p.rename(A, 'dir', 'renamed');
      expect(await names(A, '')).toEqual(['renamed']);
      expect(await text(A, 'renamed/sub/b.txt')).toBe('B');
      expect(await text(A, 'renamed/big.bin')).toBe(big());
    });
    it('changes only the letter case', async () => {
      await p.writeFile(A, 'a.txt', 'A');
      await p.rename(A, 'a.txt', 'A.txt');
      expect(await names(A, '')).toEqual(['A.txt']);
    });
    it('rejects a clash', async () => {
      await p.writeFile(A, 'a.txt', 'A');
      await p.writeFile(A, 'b.txt', 'B');
      expect(await errCode(() => p.rename(A, 'a.txt', 'b.txt'))).toBe('Exists');
      expect(await text(A, 'a.txt')).toBe('A');
      expect(await text(A, 'b.txt')).toBe('B');
    });
    it('rejects invalid names', async () => {
      await p.writeFile(A, 'a.txt', 'A');
      expect(await errCode(() => p.rename(A, 'a.txt', 'x/y'))).toBe('InvalidName');
      expect(await errCode(() => p.rename(A, 'a.txt', ''))).toBe('InvalidName');
      expect(await errCode(() => p.rename(A, 'a.txt', 'CON'))).toBe('InvalidName');
    });
    it('rejects renaming the root', async () => {
      expect(await errCode(() => p.rename(A, '', 'x'))).toBe('NotAllowed');
    });
  });

  describe('delete', () => {
    it('deletes a file permanently', async () => {
      await p.writeFile(A, 'a.txt', 'A');
      await p.delete(A, 'a.txt', { permanent: true });
      expect(await exists(A, 'a.txt')).toBe(false);
    });
    it('deletes a folder recursively', async () => {
      await seedTree(A);
      await p.delete(A, 'dir', { permanent: true });
      expect(await names(A, '')).toEqual([]);
    });
    it('rejects non-permanent delete without a real trash', async () => {
      await p.writeFile(A, 'a.txt', 'A');
      if (!p.capabilities().realTrash) {
        expect(await errCode(() => p.delete(A, 'a.txt', { permanent: false }))).toBe('Unsupported');
        expect(await exists(A, 'a.txt')).toBe(true);
      }
    });
    it('refuses to delete the root, and reports missing paths', async () => {
      expect(await errCode(() => p.delete(A, '', { permanent: true }))).toBe('NotAllowed');
      expect(await errCode(() => p.delete(A, 'nope', { permanent: true }))).toBe('NotFound');
    });
  });

  describe('copy', () => {
    it('copies a file into a folder', async () => {
      await p.writeFile(A, 'a.txt', 'A');
      await p.createDirectory(A, 'd');
      await p.copy(loc(A, 'a.txt'), loc(A, 'd'), noConflict);
      expect(await text(A, 'd/a.txt')).toBe('A');
      expect(await text(A, 'a.txt')).toBe('A');
    });
    it('copies a folder tree, with progress', async () => {
      await seedTree(A);
      await p.createDirectory(A, 'dest');
      const seen: number[] = [];
      let last = { bytesDone: 0, bytesTotal: 0, itemsDone: 0, itemsTotal: 0 };
      await p.copy(loc(A, 'dir'), loc(A, 'dest'), noConflict, (pr) => {
        seen.push(pr.bytesDone);
        last = {
          bytesDone: pr.bytesDone,
          bytesTotal: pr.bytesTotal ?? -1,
          itemsDone: pr.itemsDone,
          itemsTotal: pr.itemsTotal ?? -1,
        };
      });
      expect(await names(A, 'dest/dir')).toEqual(['a.txt', 'big.bin', 'sub']);
      expect(await text(A, 'dest/dir/sub/b.txt')).toBe('B');
      expect(await text(A, 'dest/dir/big.bin')).toBe(big());
      expect(last.bytesTotal).toBe(300_002);
      expect(last.bytesDone).toBe(300_002);
      expect(last.itemsTotal).toBe(5);
      expect(last.itemsDone).toBe(5);
      expect(seen.length).toBeGreaterThan(2);
    });
    it('copies across roots', async () => {
      await seedTree(A);
      await p.copy(loc(A, 'dir'), loc(B, ''), noConflict);
      expect(await text(B, 'dir/sub/b.txt')).toBe('B');
      expect(await exists(A, 'dir')).toBe(true);
    });
    it('refuses to copy a folder into itself', async () => {
      await seedTree(A);
      expect(await errCode(() => p.copy(loc(A, 'dir'), loc(A, 'dir/sub'), noConflict))).toBe(
        'NotAllowed',
      );
      expect(await names(A, 'dir/sub')).toEqual(['b.txt']);
    });
    it('copies into the same folder only through keepBoth', async () => {
      await p.writeFile(A, 'a.txt', 'A');
      const c = choose('keepBoth');
      await p.copy(loc(A, 'a.txt'), loc(A, ''), c.opts);
      expect(c.calls).toHaveLength(1);
      expect(await names(A, '')).toEqual(['a (2).txt', 'a.txt']);
    });
  });

  describe('conflicts', () => {
    const setup = async () => {
      await p.createDirectory(A, 'src');
      await p.writeFile(A, 'src/a.txt', 'new');
      await p.createDirectory(A, 'dst');
      await p.writeFile(A, 'dst/a.txt', 'old');
    };
    it('skip keeps the existing file', async () => {
      await setup();
      const c = choose('skip');
      await p.copy(loc(A, 'src/a.txt'), loc(A, 'dst'), c.opts);
      expect(c.calls).toHaveLength(1);
      expect(c.calls[0]!.dest.path).toBe('dst/a.txt');
      expect(c.calls[0]!.kind).toBe('file');
      expect(await text(A, 'dst/a.txt')).toBe('old');
    });
    it('replace overwrites the file', async () => {
      await setup();
      await p.copy(loc(A, 'src/a.txt'), loc(A, 'dst'), choose('replace').opts);
      expect(await text(A, 'dst/a.txt')).toBe('new');
      expect(await names(A, 'dst')).toEqual(['a.txt']);
    });
    it('keepBoth adds " (2)"', async () => {
      await setup();
      await p.copy(loc(A, 'src/a.txt'), loc(A, 'dst'), choose('keepBoth').opts);
      expect(await names(A, 'dst')).toEqual(['a (2).txt', 'a.txt']);
      expect(await text(A, 'dst/a (2).txt')).toBe('new');
    });
    it('folder-on-folder replace merges, asking per file', async () => {
      await p.createDirectory(A, 'src');
      await p.createDirectory(A, 'src/f');
      await p.writeFile(A, 'src/f/x.txt', 'new-x');
      await p.writeFile(A, 'src/f/y.txt', 'new-y');
      await p.createDirectory(A, 'dst');
      await p.createDirectory(A, 'dst/f');
      await p.writeFile(A, 'dst/f/x.txt', 'old-x');
      await p.writeFile(A, 'dst/f/keep.txt', 'keep');
      const answers: ConflictChoice[] = ['replace', 'skip'];
      const kinds: string[] = [];
      await p.copy(loc(A, 'src/f'), loc(A, 'dst'), {
        onConflict: async (c) => {
          kinds.push(c.kind);
          return { choice: answers.shift() ?? 'skip', applyToAll: false };
        },
      });
      expect(kinds).toEqual(['directory', 'file']);
      expect(await names(A, 'dst/f')).toEqual(['keep.txt', 'x.txt', 'y.txt']);
      expect(await text(A, 'dst/f/x.txt')).toBe('old-x');
      expect(await text(A, 'dst/f/keep.txt')).toBe('keep');
      expect(await text(A, 'dst/f/y.txt')).toBe('new-y');
    });
    it('applyToAll reuses the choice', async () => {
      await p.createDirectory(A, 'src');
      await p.createDirectory(A, 'src/f');
      await p.writeFile(A, 'src/f/x.txt', 'new-x');
      await p.writeFile(A, 'src/f/y.txt', 'new-y');
      await p.createDirectory(A, 'dst');
      await p.createDirectory(A, 'dst/f');
      await p.writeFile(A, 'dst/f/x.txt', 'old-x');
      await p.writeFile(A, 'dst/f/y.txt', 'old-y');
      const c = choose('replace', true);
      await p.copy(loc(A, 'src/f'), loc(A, 'dst'), c.opts);
      expect(c.calls).toHaveLength(1);
      expect(await text(A, 'dst/f/x.txt')).toBe('new-x');
      expect(await text(A, 'dst/f/y.txt')).toBe('new-y');
    });
    it('replace across kinds keeps both', async () => {
      await p.createDirectory(A, 'src');
      await p.writeFile(A, 'src/a', 'file');
      await p.createDirectory(A, 'dst');
      await p.createDirectory(A, 'dst/a');
      await p.copy(loc(A, 'src/a'), loc(A, 'dst'), choose('replace').opts);
      expect(await names(A, 'dst')).toEqual(['a', 'a (2)']);
      expect((await p.stat(A, 'dst/a')).kind).toBe('directory');
    });
  });

  describe('move', () => {
    it('moves a file within a root', async () => {
      await p.writeFile(A, 'a.txt', 'A');
      await p.createDirectory(A, 'd');
      await p.move(loc(A, 'a.txt'), loc(A, 'd'), noConflict);
      expect(await names(A, '')).toEqual(['d']);
      expect(await text(A, 'd/a.txt')).toBe('A');
    });
    it('moves a folder within a root', async () => {
      await seedTree(A);
      await p.createDirectory(A, 'dest');
      await p.move(loc(A, 'dir'), loc(A, 'dest'), noConflict);
      expect(await names(A, '')).toEqual(['dest']);
      expect(await text(A, 'dest/dir/big.bin')).toBe(big());
    });
    it('moves across roots', async () => {
      await seedTree(A);
      await p.move(loc(A, 'dir'), loc(B, ''), noConflict);
      expect(await names(A, '')).toEqual([]);
      expect(await text(B, 'dir/sub/b.txt')).toBe('B');
    });
    it('moving into the same folder does nothing', async () => {
      await p.writeFile(A, 'a.txt', 'A');
      await p.move(loc(A, 'a.txt'), loc(A, ''), noConflict);
      expect(await names(A, '')).toEqual(['a.txt']);
    });
    it('keeps skipped source files after a merge move', async () => {
      await p.createDirectory(A, 'src');
      await p.createDirectory(A, 'src/f');
      await p.writeFile(A, 'src/f/x.txt', 'new-x');
      await p.writeFile(A, 'src/f/y.txt', 'new-y');
      await p.createDirectory(A, 'dst');
      await p.createDirectory(A, 'dst/f');
      await p.writeFile(A, 'dst/f/x.txt', 'old-x');
      const answers: ConflictChoice[] = ['replace', 'skip'];
      await p.move(loc(A, 'src/f'), loc(A, 'dst'), {
        onConflict: async () => ({ choice: answers.shift() ?? 'skip', applyToAll: false }),
      });
      expect(await names(A, 'src/f')).toEqual(['x.txt']);
      expect(await text(A, 'dst/f/y.txt')).toBe('new-y');
      expect(await text(A, 'dst/f/x.txt')).toBe('old-x');
    });
  });

  describe('failure injection and abort (F-14)', () => {
    const failMidFile = () => {
      env.setFaults({
        onChunk: ({ srcPath, bytesWritten }) => {
          if (srcPath.endsWith('big.bin') && bytesWritten > 0) throw new Error('injected failure');
        },
      });
    };
    it('a failed file copy leaves no partial target', async () => {
      await p.writeFile(A, 'big.bin', big());
      await p.createDirectory(A, 'd');
      failMidFile();
      expect(await errCode(() => p.copy(loc(A, 'big.bin'), loc(A, 'd'), noConflict))).not.toBe(
        'no-error',
      );
      env.setFaults(null);
      expect(await names(A, 'd')).toEqual([]);
      expect(await text(A, 'big.bin')).toBe(big());
    });
    it('a failed replace keeps the old destination content', async () => {
      await p.writeFile(A, 'big.bin', big());
      await p.createDirectory(A, 'd');
      await p.writeFile(A, 'd/big.bin', 'old');
      failMidFile();
      expect(
        await errCode(() => p.copy(loc(A, 'big.bin'), loc(A, 'd'), choose('replace').opts)),
      ).not.toBe('no-error');
      env.setFaults(null);
      expect(await text(A, 'd/big.bin')).toBe('old');
    });
    it('a failed folder copy removes the folders it created', async () => {
      await seedTree(A);
      await p.createDirectory(A, 'dest');
      failMidFile();
      expect(await errCode(() => p.copy(loc(A, 'dir'), loc(A, 'dest'), noConflict))).not.toBe(
        'no-error',
      );
      env.setFaults(null);
      expect(await names(A, 'dest')).toEqual([]);
      expect(await names(A, 'dir')).toEqual(['a.txt', 'big.bin', 'sub']);
    });
    it('a failed merge removes only the files it created', async () => {
      await seedTree(A);
      await p.createDirectory(A, 'dest');
      await p.createDirectory(A, 'dest/dir');
      await p.writeFile(A, 'dest/dir/old.txt', 'old');
      failMidFile();
      const code = await errCode(() =>
        p.copy(loc(A, 'dir'), loc(A, 'dest'), choose('replace').opts),
      );
      expect(code).not.toBe('no-error');
      env.setFaults(null);
      expect(await names(A, 'dest/dir')).toEqual(['old.txt']);
    });
    it('a failed move leaves the source intact and no target (same root)', async () => {
      await seedTree(A);
      await p.createDirectory(A, 'dest');
      failMidFile();
      expect(await errCode(() => p.move(loc(A, 'dir'), loc(A, 'dest'), noConflict))).not.toBe(
        'no-error',
      );
      env.setFaults(null);
      expect(await names(A, 'dest')).toEqual([]);
      expect(await names(A, 'dir')).toEqual(['a.txt', 'big.bin', 'sub']);
      expect(await text(A, 'dir/big.bin')).toBe(big());
    });
    it('a failed move leaves the source intact and no target (cross root)', async () => {
      await p.writeFile(A, 'big.bin', big());
      failMidFile();
      expect(await errCode(() => p.move(loc(A, 'big.bin'), loc(B, ''), noConflict))).not.toBe(
        'no-error',
      );
      env.setFaults(null);
      expect(await names(B, '')).toEqual([]);
      expect(await text(A, 'big.bin')).toBe(big());
    });
    it('cancel mid-copy rolls back and reports Aborted', async () => {
      await seedTree(A);
      await p.createDirectory(A, 'dest');
      const ac = new AbortController();
      const code = await errCode(() =>
        p.copy(
          loc(A, 'dir'),
          loc(A, 'dest'),
          noConflict,
          (pr) => {
            if (pr.itemsDone >= 2) ac.abort();
          },
          ac.signal,
        ),
      );
      expect(code).toBe('Aborted');
      expect(await names(A, 'dest')).toEqual([]);
      expect(await names(A, 'dir')).toEqual(['a.txt', 'big.bin', 'sub']);
    });
    it('cancel mid-move keeps the source', async () => {
      await seedTree(A);
      const ac = new AbortController();
      const code = await errCode(() =>
        p.move(
          loc(A, 'dir'),
          loc(B, ''),
          noConflict,
          (pr) => {
            if (pr.bytesDone > 0) ac.abort();
          },
          ac.signal,
        ),
      );
      expect(code).toBe('Aborted');
      expect(await names(B, '')).toEqual([]);
      expect(await text(A, 'dir/big.bin')).toBe(big());
    });
  });
}
