// M-10: viewer.html for a media file navigates ← → over its folder, like the in-app lightbox.
// The opener's sort isn't known here, so the default (name, natural) order is used; hidden files
// follow the setting. Navigation updates the URL, so a reload stays on the current item.
import { useEffect, useState } from 'preact/hooks';
import type { Entry, Loc } from '../providers/types';
import { provider } from '../app/services';
import { Lightbox } from '../components/Lightbox/Lightbox';
import { buildSequence } from '../media/sequence';
import { visibleEntries } from '../state/sorting';
import { settings } from '../state/settings';
import { basename, dirname } from '../lib/paths';

export function StandaloneLightbox({ loc }: { loc: Loc }) {
  const [seq, setSeq] = useState<{ items: Entry[]; index: number } | null>(null);
  useEffect(() => {
    void (async () => {
      const all: Entry[] = [];
      for await (const e of provider.list(loc.rootId, dirname(loc.path))) all.push(e);
      const items = buildSequence(
        visibleEntries(all, {
          showHidden: settings.value.showHidden,
          filter: '',
          sort: { key: 'name', dir: 1 },
        }),
        { includeAudio: settings.value.audioInLightbox },
      );
      let index = items.findIndex((e) => e.path === loc.path);
      if (index < 0) {
        items.splice(0, items.length, await provider.stat(loc.rootId, loc.path));
        index = 0;
      }
      setSeq({ items, index });
    })().catch(() => setSeq({ items: [], index: 0 }));
  }, []);
  if (!seq) return <div class="viewer-message">Loading…</div>;
  if (seq.items.length === 0) {
    return (
      <div class="viewer-message" role="alert">
        This file could not be opened.
      </div>
    );
  }
  return (
    <Lightbox
      rootId={loc.rootId}
      items={seq.items}
      index={seq.index}
      onIndex={(i) => {
        const e = seq.items[i];
        if (!e) return;
        const q = new URLSearchParams({ root: loc.rootId, path: e.path });
        history.replaceState(null, '', `?${q.toString()}`);
        document.title = `${basename(e.path)} – TableTop`;
      }}
    />
  );
}
