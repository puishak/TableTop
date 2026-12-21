// Thumbnails (B-10, M-8, spec §9.1): at most 4 generated at a time, images via createImageBitmap with
// resize, videos from a frame at about 1 s, cached in memory by (path, size, lastModified) in an LRU whose
// evicted entries' object URLs are revoked. Requests are cancellable (a tile scrolled away).
import { categoryOf, mimeOf } from './types';

export class Aborted extends Error {
  constructor() {
    super('Aborted');
    this.name = 'AbortError';
  }
}

/** Runs at most `max` tasks at a time. A task whose signal is aborted while queued never starts. */
export class Limiter {
  private running = 0;
  private queue: Array<() => void> = [];
  constructor(readonly max: number) {}

  get active(): number {
    return this.running;
  }
  get waiting(): number {
    return this.queue.length;
  }

  run<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const start = () => {
        if (signal?.aborted) {
          reject(new Aborted());
          this.next();
          return;
        }
        this.running++;
        task()
          .then(resolve, reject)
          .finally(() => {
            this.running--;
            this.next();
          });
      };
      if (this.running < this.max) start();
      else {
        this.queue.push(start);
        signal?.addEventListener('abort', () => {
          const i = this.queue.indexOf(start);
          if (i >= 0) {
            this.queue.splice(i, 1);
            reject(new Aborted());
          }
        });
      }
    });
  }

  private next(): void {
    if (this.running >= this.max) return;
    this.queue.shift()?.();
  }
}

/** Least-recently-used map; `onEvict` runs for entries pushed out (revokes their URLs). */
export class Lru<K, V> {
  private map = new Map<K, V>();
  constructor(
    readonly capacity: number,
    private onEvict: (v: V, k: K) => void = () => {},
  ) {}

  get size(): number {
    return this.map.size;
  }
  get(k: K): V | undefined {
    const v = this.map.get(k);
    if (v !== undefined) {
      this.map.delete(k);
      this.map.set(k, v);
    }
    return v;
  }
  has(k: K): boolean {
    return this.map.has(k);
  }
  set(k: K, v: V): void {
    if (this.map.has(k)) this.map.delete(k);
    this.map.set(k, v);
    while (this.map.size > this.capacity) {
      const [oldK, oldV] = this.map.entries().next().value as [K, V];
      this.map.delete(oldK);
      this.onEvict(oldV, oldK);
    }
  }
  clear(): void {
    for (const [k, v] of this.map) this.onEvict(v, k);
    this.map.clear();
  }
}

export interface ThumbSource {
  rootId: string;
  path: string;
  name: string;
  size?: number;
  lastModified?: number;
}

export function thumbKey(s: ThumbSource, px: number): string {
  return `${s.rootId}\0${s.path}\0${s.size ?? ''}\0${s.lastModified ?? ''}\0${px}`;
}

/** Whether a thumbnail can be made for this file name. */
export function hasThumb(name: string): boolean {
  const c = categoryOf(name);
  return c === 'image' || c === 'video';
}

const CONCURRENCY = 4;
const limiter = new Limiter(CONCURRENCY);
const cache = new Lru<string, string>(400, (url) => URL.revokeObjectURL(url));
/** Requests in flight, shared by everyone asking for the same key. */
const inflight = new Map<
  string,
  { promise: Promise<string | null>; users: number; ac: AbortController }
>();

/** Exposed for tests and the dev hooks. */
export const thumbStats = {
  get cached() {
    return cache.size;
  },
  get active() {
    return limiter.active;
  },
};

function abortable<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new Aborted());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new Aborted());
    signal.addEventListener('abort', onAbort, { once: true });
    p.then(
      (v) => {
        signal.removeEventListener('abort', onAbort);
        resolve(v);
      },
      (e: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

async function toUrl(bitmap: ImageBitmap): Promise<string> {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2D context');
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.8 });
  return URL.createObjectURL(blob);
}

/** Fits (w, h) inside a px × px box, never upscaling. */
export function fitBox(w: number, h: number, px: number): { w: number; h: number } {
  const k = Math.min(1, px / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

async function imageThumb(file: File, px: number): Promise<string> {
  try {
    // Decode at full size once, to learn the aspect ratio, then resize (createImageBitmap resizes on decode
    // only for one fixed dimension; keeping both avoids distortion).
    const full = await createImageBitmap(file);
    const { w, h } = fitBox(full.width, full.height, px);
    const small = await createImageBitmap(full, {
      resizeWidth: w,
      resizeHeight: h,
      resizeQuality: 'medium',
    });
    full.close();
    return await toUrl(small);
  } catch {
    // SVG (and anything createImageBitmap rejects from a Blob): decode through an <img>. Files from the
    // file system may carry no MIME type, and an untyped SVG does not decode as an image.
    const src = URL.createObjectURL(new Blob([file], { type: mimeOf(file.name) }));
    try {
      const img = new Image();
      img.src = src;
      await img.decode();
      const { w, h } = fitBox(img.naturalWidth || px, img.naturalHeight || px, px);
      return await toUrl(await createImageBitmap(img, { resizeWidth: w, resizeHeight: h }));
    } finally {
      URL.revokeObjectURL(src);
    }
  }
}

function videoThumb(file: File, px: number, signal: AbortSignal): Promise<string> {
  const src = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'metadata';
  video.playsInline = true;
  const cleanup = () => {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(src);
  };
  return new Promise<string>((resolve, reject) => {
    const fail = (e: unknown) => {
      cleanup();
      reject(e instanceof Error ? e : new Error('Video thumbnail failed'));
    };
    signal.addEventListener('abort', () => fail(new Aborted()), { once: true });
    video.onerror = () => fail(new Error('Video cannot be decoded'));
    video.onloadedmetadata = () => {
      const d = Number.isFinite(video.duration) ? video.duration : 0;
      video.currentTime = Math.min(1, d / 2);
    };
    video.onseeked = () => {
      const { w, h } = fitBox(video.videoWidth || px, video.videoHeight || px, px);
      createImageBitmap(video, { resizeWidth: w, resizeHeight: h })
        .then(toUrl)
        .then((u) => {
          cleanup();
          resolve(u);
        }, fail);
    };
    video.src = src;
  });
}

/**
 * Object URL of a thumbnail no larger than px × px, or null when none can be made (unsupported, broken
 * file). Rejects with Aborted when `signal` fires first. URLs stay valid while cached; callers must not
 * revoke them.
 */
export async function getThumb(
  s: ThumbSource,
  px: number,
  read: () => Promise<File>,
  signal: AbortSignal,
): Promise<string | null> {
  const key = thumbKey(s, px);
  const hit = cache.get(key);
  if (hit) return hit;
  const cat = categoryOf(s.name);
  if (cat !== 'image' && cat !== 'video') return null;
  let job = inflight.get(key);
  if (!job) {
    const ac = new AbortController();
    const promise = limiter
      .run(async () => {
        const file = await read();
        return cat === 'image' ? imageThumb(file, px) : videoThumb(file, px, ac.signal);
      }, ac.signal)
      .then(
        (url) => {
          cache.set(key, url);
          return url;
        },
        (e: unknown) => {
          if (e instanceof Aborted) throw e;
          return null; // undecodable: show the icon
        },
      )
      .finally(() => inflight.delete(key));
    job = { promise, users: 0, ac };
    inflight.set(key, job);
  }
  const j = job;
  j.users++;
  const release = () => {
    j.users--;
    if (j.users === 0) j.ac.abort(); // nobody wants it any more: cancel (queued or running video)
  };
  signal.addEventListener('abort', release, { once: true });
  try {
    return await abortable(j.promise, signal);
  } finally {
    if (!signal.aborted) {
      signal.removeEventListener('abort', release);
      j.users--;
    }
  }
}
