// Dev/E2E-only hooks for viewer.html (compiled out of production builds).
import { liveUrlCount } from '../media/urlWindow';

export function installViewerDevHooks(): void {
  (window as unknown as { __tabletopViewer: object }).__tabletopViewer = {
    liveObjectUrls: liveUrlCount,
  };
}
