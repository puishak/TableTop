// viewer.html?root=<rootId>&path=<path> (spec §2.2): re-resolves the root handle from IndexedDB, so it
// survives a reload and does not depend on the opener tab.
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import '../styles/base.css';
import '../app/app.css';
import './viewer.css';
import { provider } from '../app/services';
import { FileViewer } from '../components/viewers/FileViewer';
import { StandaloneLightbox } from './StandaloneLightbox';
import { categoryOf } from '../media/types';
import { DialogHost } from '../components/Dialog';
import { canLeave, docDirty, pendingAnchor, setDocNav } from '../components/viewers/nav';
import { viewerUrl } from '../app/open';
import { extensionUrl } from '../lib/chromeApi';
import { locToHash } from '../state/route';
import '../components/viewers/registerDocs';
import { ViewerHeader } from '../components/viewers/ViewerHeader';
import { basename } from '../lib/paths';
import { loadSettings, settings } from '../state/settings';
import type { Loc } from '../providers/types';

type State =
  | { kind: 'checking' }
  | { kind: 'ready' }
  | { kind: 'locked'; name: string }
  | { kind: 'error'; message: string };

export function parseViewerParams(search: string): Loc | null {
  const q = new URLSearchParams(search);
  const rootId = q.get('root');
  const path = q.get('path');
  return rootId && path !== null ? { rootId, path } : null;
}

function ViewerPage() {
  const [loc, setLoc] = useState(() => parseViewerParams(location.search));
  const [state, setState] = useState<State>({ kind: 'checking' });

  // MD-4 inside viewer.html: Markdown links open in this tab; folders open the explorer.
  useEffect(() => {
    setDocNav({
      openFile: (next, hash) =>
        void canLeave().then((ok) => {
          if (!ok) return;
          pendingAnchor.value = hash || null;
          history.pushState(null, '', viewerUrl(next));
          setLoc(next);
        }),
      openFolder: (folder) =>
        void canLeave().then((ok) => {
          if (ok) location.href = extensionUrl(`app.html${locToHash(folder)}`);
        }),
    });
    const onPop = () => setLoc(parseViewerParams(location.search));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Title with the dirty marker (MD-6).
  const dirty = docDirty.value;
  useEffect(() => {
    if (loc) document.title = `${dirty ? '● ' : ''}${basename(loc.path)} – TableTop`;
  }, [loc?.path, dirty]);

  useEffect(() => {
    const settingsLoaded = loadSettings().then(() => {
      const t = settings.value.theme;
      if (t !== 'system') document.documentElement.dataset.theme = t;
    });
    if (!loc) {
      setState({ kind: 'error', message: 'Nothing to show: the link is missing a file.' });
      return;
    }
    void (async () => {
      await settingsLoaded; // the remembered Markdown mode (MD-2) must be known before rendering
      const root = (await provider.listRoots()).find((r) => r.id === loc.rootId);
      if (!root) {
        setState({
          kind: 'error',
          message: 'This file is in a folder that is no longer in TableTop.',
        });
        return;
      }
      setState(
        (await provider.ensurePermission(loc.rootId, 'read'))
          ? { kind: 'ready' }
          : { kind: 'locked', name: root.name },
      );
    })();
  }, []);

  if (!loc || state.kind === 'error') {
    return (
      <main class="viewer-page" data-testid="viewer-root">
        <p class="viewer-message" role="alert">
          {state.kind === 'error' ? state.message : 'Nothing to show.'}
        </p>
      </main>
    );
  }
  const cat = categoryOf(basename(loc.path));
  if (state.kind === 'ready' && (cat === 'image' || cat === 'video')) {
    return (
      <main class="viewer-page" data-testid="viewer-root">
        <StandaloneLightbox loc={loc} />
      </main>
    );
  }
  return (
    <main class="viewer-page" data-testid="viewer-root">
      <ViewerHeader loc={loc} />
      <div class="viewer-body">
        {state.kind === 'checking' && <div class="viewer-message">Loading…</div>}
        {state.kind === 'locked' && (
          <div class="viewer-message" data-testid="needs-permission">
            <p>TableTop needs permission to open “{state.name}” again.</p>
            <button
              class="primary"
              onClick={() =>
                void provider
                  .ensurePermission(loc.rootId, 'read')
                  .then((ok) => ok && setState({ kind: 'ready' }))
              }
            >
              Reconnect
            </button>
          </div>
        )}
        {state.kind === 'ready' && <FileViewer key={loc.path} loc={loc} autoPlay />}
      </div>
      <DialogHost />
    </main>
  );
}

const el = document.getElementById('viewer');
if (el) render(<ViewerPage />, el);

if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  void import('./devHooks').then((m) => m.installViewerDevHooks());
}
