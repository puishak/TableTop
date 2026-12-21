// In-app viewer (spec §7.1): double-click / Enter on a file opens it over the list. Esc closes and
// returns focus to the list, where the item stays focused.
import { signal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Loc } from '../providers/types';
import { FileViewer } from './viewers/FileViewer';
import { ViewerHeader } from './viewers/ViewerHeader';
import { focusList, setFileOpener } from '../app/actions';
import { current } from '../state/location';
import { settings } from '../state/settings';
import { categoryOf } from '../media/types';
import { openLightbox } from './Lightbox/LightboxHost';
import { openInNewTab } from '../app/open';
import { canLeave, pendingAnchor, setDocNav } from './viewers/nav';
import { navigate } from '../state/history';
import './viewers/registerDocs';

export const viewing = signal<Loc | null>(null);

setFileOpener((e) => {
  const c = current.value;
  if (!c) return;
  const cat = categoryOf(e.name);
  // M-1: images and videos open in the lightbox (audio too, when it is part of the sequence).
  if (cat === 'image' || cat === 'video' || (cat === 'audio' && settings.value.audioInLightbox)) {
    openLightbox(c.rootId, e);
  } else viewing.value = { rootId: c.rootId, path: e.path };
});

/** Closes the viewer unless a guard (unsaved changes, MD-6) vetoes it. */
export async function closeViewer(): Promise<boolean> {
  if (!(await canLeave())) return false;
  viewing.value = null;
  setTimeout(focusList, 0);
  return true;
}

// MD-4: links inside documents.
setDocNav({
  openFile: (loc, hash) => {
    void canLeave().then((ok) => {
      if (!ok) return;
      pendingAnchor.value = hash || null;
      viewing.value = loc;
    });
  },
  openFolder: (loc) => {
    void closeViewer().then(async (ok) => {
      if (ok) await navigate(loc);
    });
  },
});

export function ViewerOverlay() {
  const loc = viewing.value;
  const ref = useRef<HTMLDivElement>(null);
  // Layout effects: the listener and focus are in place before the browser can deliver a key press.
  // An Esc that arrives while focus is outside the viewer (still mounting its content, or a focused
  // control removed) still closes the viewer.
  useLayoutEffect(() => {
    if (!loc) return;
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Focus inside the viewer: its own handler runs. Focus behind it (the list, which may still hold
      // focus while the viewer mounts) or nowhere: the Esc is still the viewer's.
      const a = document.activeElement;
      if (a && a !== document.body && a.closest('[data-modal-open="true"]')) return;
      if (document.querySelector('[role="alertdialog"], .dialog-backdrop')) return;
      e.preventDefault();
      void closeViewer();
    };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [loc]);
  useLayoutEffect(() => {
    if (loc) ref.current?.focus();
  }, [loc?.rootId, loc?.path]);
  if (!loc) return null;
  return (
    <div
      class="viewer-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={loc.path}
      data-modal-open="true"
      data-testid="viewer-overlay"
      tabIndex={-1}
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && (!e.defaultPrevented || editorEscape(e.target))) {
          e.preventDefault();
          void closeViewer();
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          void openInNewTab(loc);
        }
      }}
    >
      <ViewerHeader loc={loc} onClose={() => void closeViewer()} />
      <div class="viewer-body">
        <FileViewer key={`${loc.rootId}:${loc.path}`} loc={loc} />
      </div>
    </div>
  );
}

/**
 * CodeMirror marks every Escape as handled, even when nothing (tooltip, panel,
 * multi-selection) consumed it. Treat such an Escape as ours.
 */
function editorEscape(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const ed = target.closest('.cm-editor');
  if (!ed) return false;
  return !ed.querySelector('.cm-tooltip, .cm-panel');
}
