// Global keyboard shortcuts (B-6…B-8, Ctrl+H). List-specific keys live in FileList.
import { back, forward, up } from '../state/history';
import { refresh } from '../state/location';
import { settings, updateSettings } from '../state/settings';
import { focusFilter } from '../components/FilterBox';
import { editBreadcrumb } from '../components/Breadcrumb';
import { newTextFile } from './newFile';

export type KeyHandler = (e: KeyboardEvent) => boolean;
const extra: KeyHandler[] = [];
/** Later milestones register more global shortcuts; return true when handled. */
export function addGlobalKeys(h: KeyHandler): void {
  extra.push(h);
}

function inTextField(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

/** True while a modal layer (viewer, lightbox, dialog) owns the keyboard. */
export function modalOpen(): boolean {
  return document.querySelector('[data-modal-open="true"]') !== null;
}

export function installGlobalKeys(): () => void {
  const onKey = (e: KeyboardEvent) => {
    for (const h of extra) if (h(e)) return e.preventDefault();
    if (modalOpen()) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const text = inTextField(e.target);
    let handled = true;
    if (e.key === 'F5' && !ctrl) void refresh();
    else if (ctrl && e.altKey && e.code === 'KeyN')
      void newTextFile(); // F-2 (AltGr+N on some layouts)
    else if (ctrl && !e.altKey && (e.key === 'h' || e.key === 'H'))
      updateSettings({ showHidden: !settings.value.showHidden });
    else if (ctrl && !e.altKey && (e.key === 'f' || e.key === 'F')) focusFilter();
    else if (ctrl && !e.altKey && (e.key === 'l' || e.key === 'L')) editBreadcrumb();
    else if (e.altKey && !ctrl && e.key === 'ArrowLeft') back();
    else if (e.altKey && !ctrl && e.key === 'ArrowRight') forward();
    else if (e.altKey && !ctrl && e.key === 'ArrowUp') up();
    else if (e.key === 'Backspace' && !text && !ctrl && !e.altKey) up();
    else handled = false;
    if (handled) e.preventDefault();
  };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
}
