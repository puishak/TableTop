import { useEffect } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Sidebar } from '../components/Sidebar';
import { Toolbar } from '../components/Toolbar';
import { FileList } from '../components/FileList';
import { StatusBar } from '../components/StatusBar';
import { roots, rootsLoaded, loadRoots, addRoot, reconnect, rootById } from '../state/roots';
import { current, load, refresh } from '../state/location';
import { initHistory, locFromUrl, navigate } from '../state/history';
import { loadSettings, settings } from '../state/settings';
import { installGlobalKeys } from './keys';
import { provider } from './services';
import { ViewerOverlay } from '../components/ViewerOverlay';
import { ContextMenu } from '../components/ContextMenu';
import { LightboxHost } from '../components/Lightbox/LightboxHost';
import { DialogHost } from '../components/Dialog';
import './menus';
import './fileOps';
import './polish';
import { PreviewPane } from '../components/PreviewPane';
import { PropertiesHost } from '../components/Properties';
import { SettingsHost } from '../components/SettingsPanel';
import { HelpHost } from '../components/HelpOverlay';
import { Toasts } from '../components/Toasts';
import { TrashView } from '../components/TrashView';
import { trashView } from '../state/trashView';
import type { Loc } from '../providers/types';

/** Overlays added by later milestones (viewer, lightbox, dialogs, toasts). */
const overlays: Array<() => ComponentChildren> = [];
export function addOverlay(fn: () => ComponentChildren): void {
  overlays.push(fn);
}

/** Where to go for a URL location (or none): the location if its root is usable, else the first usable root. */
async function goTo(loc: Loc | null): Promise<void> {
  const target = loc && rootById(loc.rootId) ? loc : null;
  if (target) {
    await navigate(target, { replace: true });
    return;
  }
  const first = roots.value.find((r) => r.granted);
  if (first) await navigate({ rootId: first.info.id, path: '' }, { replace: true });
}

export function App() {
  useEffect(() => {
    const off = installGlobalKeys();
    void (async () => {
      await loadSettings();
      await loadRoots();
      initHistory((loc) => {
        if (loc && rootById(loc.rootId)) void load(loc);
      });
      await goTo(locFromUrl());
    })();
    // Change detection without FileSystemObserver: refresh when the window regains focus (spec §2.4).
    const onFocus = () => {
      if (!provider.capabilities().watch) void refresh();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      off();
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  // Theme (light/dark/system).
  const theme = settings.value.theme;
  useEffect(() => {
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }, [theme]);

  const cur = current.value;
  const curRoot = cur ? rootById(cur.rootId) : undefined;
  let main: ComponentChildren;
  if (!rootsLoaded.value) main = null;
  else if (roots.value.length === 0) {
    main = (
      <div class="app-empty" data-testid="no-roots">
        <h1>TableTop</h1>
        <p>No folders yet. Grant access to a folder to start browsing.</p>
        <button
          class="primary"
          onClick={() => void addRoot().then((i) => i && navigate({ rootId: i.id, path: '' }))}
        >
          Add folder
        </button>
      </div>
    );
  } else if (curRoot && !curRoot.granted) {
    main = (
      <div class="app-empty" data-testid="needs-permission">
        <p>TableTop needs permission to open “{curRoot.info.name}” again.</p>
        <button
          class="primary"
          onClick={() =>
            void reconnect(curRoot.info.id).then(async (ok) => {
              if (ok) await refresh();
            })
          }
        >
          Reconnect
        </button>
      </div>
    );
  } else if (!cur) {
    main = (
      <div class="app-empty">
        <p>Choose a folder in the sidebar.</p>
      </div>
    );
  } else if (trashView.value === cur.rootId) main = <TrashView rootId={cur.rootId} />;
  else
    main = settings.value.previewPane ? (
      <div class="main-split">
        <FileList />
        <PreviewPane />
      </div>
    ) : (
      <FileList />
    );

  return (
    <div class="layout" data-testid="app-root">
      <Toolbar />
      <Sidebar />
      <main class="main">{main}</main>
      <StatusBar />
      <ViewerOverlay />
      <LightboxHost />
      {overlays.map((o) => o())}
      <ContextMenu />
      <Toasts />
      <PropertiesHost />
      <SettingsHost />
      <HelpHost />
      <DialogHost />
    </div>
  );
}
