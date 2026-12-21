import { describe, it, expect } from 'vitest';
import { buildSequence, stepIndex, windowIndices } from '../../src/media/sequence';
import { visibleEntries } from '../../src/state/sorting';
import type { Entry } from '../../src/providers/types';
import { UrlWindow } from '../../src/media/urlWindow';

const f = (name: string, size = 0): Entry => ({ name, path: `p/${name}`, kind: 'file', size });
const d = (name: string): Entry => ({ name, path: `p/${name}`, kind: 'directory' });

describe('buildSequence', () => {
  const entries = [
    f('b10.jpg', 1),
    f('b2.mp4', 5),
    d('a.jpg'),
    f('notes.md'),
    f('a1.webm', 3),
    f('song.mp3'),
    f('z.svg', 2),
  ];
  it('keeps images and videos in the current sort order', () => {
    const v = visibleEntries(entries, {
      showHidden: false,
      filter: '',
      sort: { key: 'name', dir: 1 },
    });
    expect(buildSequence(v).map((e) => e.name)).toEqual(['a1.webm', 'b2.mp4', 'b10.jpg', 'z.svg']);
  });
  it('follows a different sort and the filter', () => {
    const v = visibleEntries(entries, {
      showHidden: false,
      filter: '1',
      sort: { key: 'size', dir: -1 },
    });
    expect(buildSequence(v).map((e) => e.name)).toEqual(['a1.webm', 'b10.jpg']);
  });
  it('includes audio only when asked', () => {
    expect(buildSequence(entries, { includeAudio: true }).map((e) => e.name)).toContain('song.mp3');
    expect(buildSequence(entries).map((e) => e.name)).not.toContain('song.mp3');
  });
});

describe('stepIndex / windowIndices', () => {
  it('stops at the ends without wrap', () => {
    expect(stepIndex(0, -1, 5, false)).toBeNull();
    expect(stepIndex(4, 1, 5, false)).toBeNull();
    expect(stepIndex(2, 1, 5, false)).toBe(3);
  });
  it('wraps when enabled', () => {
    expect(stepIndex(0, -1, 5, true)).toBe(4);
    expect(stepIndex(4, 1, 5, true)).toBe(0);
    expect(stepIndex(0, 1, 0, true)).toBeNull();
  });
  it('windows ±2', () => {
    expect(windowIndices(0, 10, 2, false).sort()).toEqual([0, 1, 2]);
    expect(windowIndices(5, 10, 2, false).sort()).toEqual([3, 4, 5, 6, 7]);
    expect(windowIndices(0, 10, 2, true).sort((a, b) => a - b)).toEqual([0, 1, 2, 8, 9]);
    expect(windowIndices(0, 2, 2, true).sort()).toEqual([0, 1]);
  });
});

describe('UrlWindow (M-7)', () => {
  it('keeps at most the retained URLs alive while walking 1000 items', async () => {
    let created = 0;
    let revoked = 0;
    const api = {
      createObjectURL: () => `blob:${++created}`,
      revokeObjectURL: () => void revoked++,
    };
    const w = new UrlWindow(async () => new Blob(['x']), api);
    for (let i = 0; i < 1000; i++) {
      const keep = windowIndices(i, 1000, 2, false).map(String);
      w.retain(keep);
      await Promise.all(keep.map((k) => w.get(k)));
      expect(w.size).toBeLessThanOrEqual(5);
    }
    expect(created - revoked).toBe(w.size);
    w.dispose();
    expect(created).toBe(revoked);
  });
  it('drops loads that finish after their key left the window', async () => {
    let created = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const w = new UrlWindow(
      async () => {
        await gate;
        return new Blob(['x']);
      },
      { createObjectURL: () => `blob:${++created}`, revokeObjectURL: () => {} },
    );
    w.retain(['a']);
    const late = w.get('a');
    w.retain(['b']);
    release();
    await expect(late).rejects.toThrow();
    expect(w.size).toBe(0);
    expect(created).toBe(0);
  });
  it('dedupes concurrent loads', async () => {
    let loads = 0;
    const w = new UrlWindow(
      async () => {
        loads++;
        return new Blob(['x']);
      },
      { createObjectURL: () => 'blob:1', revokeObjectURL: () => {} },
    );
    await Promise.all([w.get('a'), w.get('a')]);
    expect(loads).toBe(1);
  });
});
