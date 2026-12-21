// In-app lightbox (M-1): opening an image or video shows the overlay at that item, over the sequence
// built from the list's current sort and filter (M-2). Esc returns focus to the item (M-9).
import { signal } from '@preact/signals';
import type { Entry } from '../../providers/types';
import { Lightbox, type LightboxProps } from './Lightbox';
import { buildSequence } from '../../media/sequence';
import { visible } from '../../state/location';
import { settings } from '../../state/settings';
import { selectPath } from '../../state/selection';
import { focusList } from '../../app/actions';

interface LbState {
  rootId: string;
  items: Entry[];
  index: number;
}
export const lightbox = signal<LbState | null>(null);

/** Extension points for later milestones (M5 Delete/F2, M6 filmstrip). */
export const lightboxExtras: Pick<LightboxProps, 'onKey' | 'footer'> = {};

export function openLightbox(rootId: string, entry: Entry): void {
  const items = buildSequence(visible.value, { includeAudio: settings.value.audioInLightbox });
  const index = items.findIndex((e) => e.path === entry.path);
  lightbox.value = index < 0 ? { rootId, items: [entry], index: 0 } : { rootId, items, index };
}

export function closeLightbox(i: number): void {
  const s = lightbox.value;
  lightbox.value = null;
  const e = s?.items[i];
  if (e) selectPath(e.path);
  setTimeout(focusList, 0);
}

export function LightboxHost() {
  const s = lightbox.value;
  if (!s) return null;
  return (
    <Lightbox
      key={`${s.rootId}:${s.items[0]?.path ?? ''}`}
      rootId={s.rootId}
      items={s.items}
      index={s.index}
      onIndex={(i) => {
        // Remember the position so a re-render (e.g. items changed) keeps it.
        if (lightbox.value) lightbox.value.index = i;
      }}
      onClose={closeLightbox}
      onKey={lightboxExtras.onKey}
      footer={lightboxExtras.footer}
    />
  );
}
