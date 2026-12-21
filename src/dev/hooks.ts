// Dev/E2E-only window hooks (compiled out of production builds). E2E specs use them to seed fixtures
// without the 10k folder, to simulate a lost permission (B-2), and to read state.
import { devProvider } from '../app/services';
import { loadRoots, roots } from '../state/roots';
import { navigate } from '../state/history';
import { SEED_MARKER, seedDemo, type SeedOptions } from './seed';
import { liveUrlCount } from '../media/urlWindow';

export interface DevHooks {
  marker: string;
  seed(opts?: SeedOptions): Promise<string>;
  lockRoot(rootId: string): Promise<void>;
  /** Live lightbox object URLs (M-7). */
  liveObjectUrls(): number;
  /** F-14 failure injection: file copies throw after `bytes` bytes (null: off). */
  failCopiesAfter(bytes: number | null): void;
  /** Copy/move without native move(), as across roots (copy, verify, delete). */
  forceMoveFallback(on: boolean): void;
}

declare global {
  interface Window {
    __tabletop?: DevHooks;
  }
}

export function installDevHooks(): void {
  window.__tabletop = {
    marker: SEED_MARKER,
    async seed(opts) {
      const info = await seedDemo(devProvider(), opts);
      await loadRoots();
      await navigate({ rootId: info.id, path: '' });
      return info.id;
    },
    liveObjectUrls: liveUrlCount,
    failCopiesAfter(bytes) {
      devProvider().faults =
        bytes === null
          ? null
          : {
              onChunk: ({ srcPath, bytesWritten }) => {
                if (bytesWritten >= bytes)
                  throw new Error(`Injected failure while copying ${srcPath}`);
              },
            };
    },
    forceMoveFallback(on) {
      devProvider().forceMoveFallback = on;
    },
    async lockRoot(rootId) {
      // As after a restart without "Allow on every visit". Not via loadRoots(): Playwright's evaluate()
      // counts as a user gesture, which would grant the permission again at once.
      devProvider().simulatedLocked.add(rootId);
      roots.value = roots.value.map((r) => (r.info.id === rootId ? { ...r, granted: false } : r));
    },
  };
}
