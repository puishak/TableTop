// M6 wiring: properties (Alt+Enter, menu), the help overlay (?), preview pane (Alt+P), list/grid
// (Alt+G), and the lightbox filmstrip (T).
// fileOps first: the lightbox key handler below wraps the one it installs.
import './fileOps';
import { current } from '../state/location';
import { settings, updateSettings, type Settings } from '../state/settings';
import { addGlobalKeys, modalOpen } from './keys';
import { setRowExtras } from '../components/FileList';
import { addMenuItems } from '../components/ContextMenu';
import { showProperties } from '../components/Properties';
import { helpOpen } from '../components/HelpOverlay';
import { lightbox, lightboxExtras } from '../components/Lightbox/LightboxHost';
import { Filmstrip } from '../components/Lightbox/Filmstrip';

function inTextField(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
}

const THEMES: Settings['theme'][] = ['system', 'light', 'dark'];
export function cycleTheme(): void {
  const i = THEMES.indexOf(settings.value.theme);
  updateSettings({ theme: THEMES[(i + 1) % THEMES.length] });
}

export function toggleView(): void {
  updateSettings({ view: settings.value.view === 'grid' ? 'list' : 'grid' });
}

addGlobalKeys((e) => {
  if (modalOpen() || inTextField(e.target)) return false;
  const ctrl = e.ctrlKey || e.metaKey;
  if (e.key === '?' && !ctrl && !e.altKey) {
    helpOpen.value = true;
    return true;
  }
  if (e.altKey && !ctrl && !e.shiftKey && e.code === 'KeyP') {
    updateSettings({ previewPane: !settings.value.previewPane });
    return true;
  }
  if (e.altKey && !ctrl && !e.shiftKey && e.code === 'KeyG') {
    toggleView();
    return true;
  }
  return false;
});

setRowExtras({
  onAltEnter: (entry) => {
    const c = current.value;
    if (c) showProperties(c.rootId, entry);
  },
});

addMenuItems((t) => {
  const c = current.value;
  const one = t.length === 1 ? t[0] : undefined;
  if (!c || !one) return [];
  return [
    {
      label: 'Properties',
      shortcut: 'Alt+Enter',
      separatorBefore: true,
      action: () => showProperties(c.rootId, one),
    },
  ];
});

const fileOpsKey = lightboxExtras.onKey;
lightboxExtras.onKey = (e, item, index) => {
  if ((e.key === 't' || e.key === 'T') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    updateSettings({ filmstrip: !settings.value.filmstrip });
    return true;
  }
  return fileOpsKey?.(e, item, index) ?? false;
};
lightboxExtras.footer = (index, go) => {
  const s = lightbox.value;
  if (!s || !settings.value.filmstrip) return null;
  return <Filmstrip rootId={s.rootId} items={s.items} index={index} go={go} />;
};
