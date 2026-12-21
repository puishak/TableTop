import { describe, it, expect } from 'vitest';
import { visibleEntries, type SortSpec } from '../../src/state/sorting';
import type { Entry } from '../../src/providers/types';
import { hashToLoc, locToHash } from '../../src/state/route';

const f = (name: string, size = 0, lastModified = 0): Entry => ({
  name,
  path: name,
  kind: 'file',
  size,
  lastModified,
});
const d = (name: string): Entry => ({ name, path: name, kind: 'directory' });
const names = (es: Entry[]) => es.map((e) => e.name);
const byName: SortSpec = { key: 'name', dir: 1 };

describe('visibleEntries', () => {
  const all = [
    f('img10.jpg', 3, 1),
    f('img2.jpg', 1, 3),
    d('zeta'),
    d('Alpha'),
    f('.hidden'),
    d('.local-explorer-trash'),
    f('B.txt', 2, 2),
  ];
  it('puts folders first and sorts naturally', () => {
    expect(names(visibleEntries(all, { showHidden: false, filter: '', sort: byName }))).toEqual([
      'Alpha',
      'zeta',
      'B.txt',
      'img2.jpg',
      'img10.jpg',
    ]);
  });
  it('reverses, keeping folders first', () => {
    expect(
      names(visibleEntries(all, { showHidden: false, filter: '', sort: { key: 'name', dir: -1 } })),
    ).toEqual(['zeta', 'Alpha', 'img10.jpg', 'img2.jpg', 'B.txt']);
  });
  it('sorts by size and modified', () => {
    expect(
      names(
        visibleEntries(all, { showHidden: false, filter: '', sort: { key: 'size', dir: 1 } }),
      ).slice(2),
    ).toEqual(['img2.jpg', 'B.txt', 'img10.jpg']);
    expect(
      names(
        visibleEntries(all, { showHidden: false, filter: '', sort: { key: 'modified', dir: -1 } }),
      ).slice(2),
    ).toEqual(['img2.jpg', 'B.txt', 'img10.jpg']);
  });
  it('shows hidden files and the trash only when asked', () => {
    expect(names(visibleEntries(all, { showHidden: true, filter: '', sort: byName }))).toContain(
      '.hidden',
    );
    expect(names(visibleEntries(all, { showHidden: true, filter: '', sort: byName }))).toContain(
      '.local-explorer-trash',
    );
  });
  it('filters by case-insensitive substring', () => {
    expect(names(visibleEntries(all, { showHidden: false, filter: 'IMG', sort: byName }))).toEqual([
      'img2.jpg',
      'img10.jpg',
    ]);
  });
});

describe('route', () => {
  it('round-trips locations', () => {
    const loc = { rootId: 'abc-1', path: 'photos/2024/a b#c%' };
    expect(locToHash(loc)).toBe('#/abc-1/photos/2024/a%20b%23c%25');
    expect(hashToLoc(locToHash(loc))).toEqual(loc);
    expect(hashToLoc('#/abc-1')).toEqual({ rootId: 'abc-1', path: '' });
    expect(hashToLoc('')).toBeNull();
    expect(hashToLoc('#/%E0%A4%A')).toBeNull();
  });
});
