// Object URLs for lightbox items, kept only within ±2 of the current one (M-7): 1000+ item folders
// must not grow memory without bound.
export type BlobLoader = (key: string) => Promise<Blob>;

const instances = new Set<UrlWindow>();

/** Live object URLs across all windows (dev/E2E introspection for M-7). */
export function liveUrlCount(): number {
  let n = 0;
  for (const w of instances) n += w.size;
  return n;
}

export class UrlWindow {
  private urls = new Map<string, string>();
  private pending = new Map<string, Promise<string>>();
  private keep: Set<string> | null = null;
  private disposed = false;

  constructor(
    private load: BlobLoader,
    private api: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'> = URL,
  ) {
    instances.add(this);
  }

  get size(): number {
    return this.urls.size;
  }

  has(key: string): boolean {
    return this.urls.has(key);
  }

  /** The object URL for `key`, loading it on first use. */
  get(key: string): Promise<string> {
    const u = this.urls.get(key);
    if (u) return Promise.resolve(u);
    let p = this.pending.get(key);
    if (!p) {
      p = this.load(key).then((blob) => {
        this.pending.delete(key);
        const existing = this.urls.get(key);
        if (existing) return existing;
        // Disposed, or left the retained window while loading: don't keep it alive.
        if (this.disposed || (this.keep && !this.keep.has(key))) throw new Error('out of window');
        const url = this.api.createObjectURL(blob);
        this.urls.set(key, url);
        return url;
      });
      p.catch(() => this.pending.delete(key));
      this.pending.set(key, p);
    }
    return p;
  }

  /** Revokes every URL whose key is not in `keep`; later loads outside `keep` are dropped. */
  retain(keep: Iterable<string>): void {
    const k = new Set(keep);
    this.keep = k;
    for (const [key, url] of this.urls) {
      if (!k.has(key)) {
        this.api.revokeObjectURL(url);
        this.urls.delete(key);
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    this.retain([]);
    instances.delete(this);
  }
}
