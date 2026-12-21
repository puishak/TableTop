// In-app viewer (spec §7.1): double-click / Enter on a file opens it over the list. Esc closes and
// returns focus to the list, where the item stays focused.
import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import type { Loc } from '../providers/types';
import { FileViewer } from './viewers/FileViewer';
import { ViewerHeader } from './viewers/ViewerHeader';
import { focusList, setFileOpener } from '../app/actions';
import { current } from '../state/location';
import { settings } from '../state/settings';
import { categoryOf } from '../media/types';
import { openLightbox } from './Lightbox/LightboxHost';
import { openInNewTab } from '../app/open';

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

/** Hooks that may veto closing (unsaved changes in M4). Return false to keep the viewer open. */
const closeGuards: Array<() => Promise<boolean> | boolean> = [];
export function addCloseGuard(g: () => Promise<boolean> | boolean): () => void {
  closeGuards.push(g);
  return () => {
    const i = closeGuards.indexOf(g);
    if (i >= 0) closeGuards.splice(i, 1);
  };
}

export async function closeViewer(): Promise<void> {
  for (const g of [...closeGuards]) if (!(await g())) return;
  viewing.value = null;
  setTimeout(focusList, 0);
}

export function ViewerOverlay() {
  const loc = viewing.value;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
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
        if (e.key === 'Escape' && !e.defaultPrevented) {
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
        <FileViewer loc={loc} />
      </div>
    </div>
  );
}
