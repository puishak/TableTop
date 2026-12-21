// M-8: the lightbox filmstrip (T toggles). Lazy thumbnails for a window of items around the current one;
// video thumbnails come from a frame at about 1 s.
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Entry } from '../../providers/types';
import { Thumb } from '../Thumb';

const AROUND = 12;
const FILM_PX = 96;

export function Filmstrip({
  rootId,
  items,
  index,
  go,
}: {
  rootId: string;
  items: Entry[];
  index: number;
  go: (i: number) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const from = Math.max(0, index - AROUND);
  const to = Math.min(items.length, index + AROUND + 1);
  useLayoutEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>('[aria-current="true"]');
    el?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [index]);
  return (
    <div
      class="filmstrip"
      role="toolbar"
      aria-label="Filmstrip"
      data-testid="filmstrip"
      ref={strip}
    >
      {items.slice(from, to).map((e, k) => {
        const i = from + k;
        return (
          <button
            key={e.path}
            class="film-item"
            aria-label={`${e.name} (${i + 1} of ${items.length})`}
            aria-current={i === index ? 'true' : undefined}
            tabIndex={-1}
            data-testid="film-item"
            onClick={() => go(i)}
          >
            <Thumb rootId={rootId} entry={e} px={FILM_PX} />
          </button>
        );
      })}
    </div>
  );
}
