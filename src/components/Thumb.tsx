// A lazy thumbnail (B-10, M-8): requested when mounted, cancelled when unmounted (scrolled away).
import { useEffect, useState } from 'preact/hooks';
import { provider } from '../app/services';
import { getThumb, hasThumb } from '../media/thumbs';
import type { Entry } from '../providers/types';
import { entryIcon } from './icons';

export function Thumb({ rootId, entry, px }: { rootId: string; entry: Entry; px: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const can = entry.kind === 'file' && hasThumb(entry.name);
  useEffect(() => {
    setUrl(null);
    if (!can) return;
    const ac = new AbortController();
    getThumb(
      {
        rootId,
        path: entry.path,
        name: entry.name,
        size: entry.size,
        lastModified: entry.lastModified,
      },
      px,
      () => provider.readFile(rootId, entry.path),
      ac.signal,
    ).then(
      (u) => !ac.signal.aborted && setUrl(u),
      () => {},
    );
    return () => ac.abort();
  }, [rootId, entry.path, entry.size, entry.lastModified, px, can]);
  return url ? (
    <img class="thumb-img" src={url} alt="" draggable={false} data-thumb="true" />
  ) : (
    <span class="thumb-icon" aria-hidden="true">
      {entryIcon(entry)}
    </span>
  );
}
