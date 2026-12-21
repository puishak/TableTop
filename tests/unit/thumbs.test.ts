import { describe, it, expect } from 'vitest';
import { Aborted, Limiter, Lru, fitBox, hasThumb, thumbKey } from '../../src/media/thumbs';

const tick = () => new Promise((r) => setTimeout(r, 0));
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

describe('Limiter', () => {
  it('never runs more than max at once, and drains in order', async () => {
    const lim = new Limiter(4);
    let running = 0;
    let peak = 0;
    const order: number[] = [];
    const gates = Array.from({ length: 10 }, deferred);
    const all = gates.map((g, i) =>
      lim.run(async () => {
        running++;
        peak = Math.max(peak, running);
        order.push(i);
        await g.promise;
        running--;
        return i;
      }),
    );
    await tick();
    expect(lim.active).toBe(4);
    expect(lim.waiting).toBe(6);
    for (const g of gates) {
      g.resolve();
      await tick();
    }
    expect(await Promise.all(all)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(peak).toBe(4);
    expect(order).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
  it('drops a queued task whose signal aborts; it never starts', async () => {
    const lim = new Limiter(1);
    const gate = deferred();
    const first = lim.run(() => gate.promise);
    const ac = new AbortController();
    let started = false;
    const second = lim.run(async () => {
      started = true;
    }, ac.signal);
    ac.abort();
    await expect(second).rejects.toBeInstanceOf(Aborted);
    gate.resolve();
    await first;
    await tick();
    expect(started).toBe(false);
    expect(lim.waiting).toBe(0);
  });
  it('keeps going after a task fails', async () => {
    const lim = new Limiter(1);
    const bad = lim.run(() => Promise.reject(new Error('x')));
    const good = lim.run(() => Promise.resolve(2));
    await expect(bad).rejects.toThrow('x');
    expect(await good).toBe(2);
  });
});

describe('Lru', () => {
  it('evicts the least recently used entry and reports it', () => {
    const evicted: string[] = [];
    const lru = new Lru<string, string>(3, (v) => evicted.push(v));
    lru.set('a', 'A');
    lru.set('b', 'B');
    lru.set('c', 'C');
    expect(lru.get('a')).toBe('A'); // a is now most recent
    lru.set('d', 'D');
    expect(evicted).toEqual(['B']);
    expect(lru.has('b')).toBe(false);
    lru.set('c', 'C2'); // refresh, no eviction
    expect(lru.size).toBe(3);
    lru.set('e', 'E');
    expect(evicted).toEqual(['B', 'A']);
    lru.clear();
    expect(evicted.sort()).toEqual(['A', 'B', 'C2', 'D', 'E']);
    expect(lru.size).toBe(0);
  });
  it('stays bounded over a long walk', () => {
    let live = 0;
    const lru = new Lru<number, number>(50, () => live--);
    for (let i = 0; i < 5000; i++) {
      lru.set(i, i);
      live++;
      expect(live).toBeLessThanOrEqual(50);
    }
  });
});

describe('thumbnail helpers', () => {
  it('fits inside the box without upscaling', () => {
    expect(fitBox(4000, 3000, 160)).toEqual({ w: 160, h: 120 });
    expect(fitBox(300, 1200, 160)).toEqual({ w: 40, h: 160 });
    expect(fitBox(50, 40, 160)).toEqual({ w: 50, h: 40 });
    expect(fitBox(0, 0, 160)).toEqual({ w: 1, h: 1 });
  });
  it('keys on path, size, modified time and box size', () => {
    const s = { rootId: 'r', path: 'a/b.jpg', name: 'b.jpg', size: 10, lastModified: 5 };
    expect(thumbKey(s, 160)).not.toBe(thumbKey({ ...s, lastModified: 6 }, 160));
    expect(thumbKey(s, 160)).not.toBe(thumbKey({ ...s, size: 11 }, 160));
    expect(thumbKey(s, 160)).not.toBe(thumbKey(s, 320));
  });
  it('knows which files get thumbnails', () => {
    expect(hasThumb('a.JPG')).toBe(true);
    expect(hasThumb('clip.webm')).toBe(true);
    expect(hasThumb('notes.md')).toBe(false);
  });
});
