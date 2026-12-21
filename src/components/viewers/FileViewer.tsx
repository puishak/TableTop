// Renders one file by category (spec §7.2). Shared by the in-app viewer overlay and viewer.html.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { Entry, Loc } from '../../providers/types';
import { provider } from '../../app/services';
import { categoryOf, type Category } from '../../media/types';
import { ImageView } from './ImageView';
import { VideoView } from './VideoView';
import { AudioView } from './AudioView';
import { PdfView } from './PdfView';
import { TextView } from './TextView';
import { UnsupportedView } from './UnsupportedView';

export interface Loaded {
  file: File;
  entry: Entry;
}

/** Category renderers that later milestones replace (markdown → MarkdownView, text → Editor). */
type Renderer = (p: { loaded: Loaded; loc: Loc; reload: () => void }) => ComponentChildren;
const overrides: Partial<Record<Category, Renderer>> = {};
export function setRenderer(cat: Category, r: Renderer): void {
  overrides[cat] = r;
}

export function useLoadedFile(loc: Loc, key = 0): { loaded: Loaded | null; error: string | null } {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastLoc = useRef('');
  useEffect(() => {
    let live = true;
    const id = `${loc.rootId}\u0000${loc.path}`;
    // A reload of the same file keeps the old content on screen (and the viewer's
    // mode) until the new content arrives.
    if (lastLoc.current !== id) setLoaded(null);
    lastLoc.current = id;
    setError(null);
    Promise.all([provider.stat(loc.rootId, loc.path), provider.readFile(loc.rootId, loc.path)])
      .then(([entry, file]) => live && setLoaded({ entry, file }))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [loc.rootId, loc.path, key]);
  return { loaded, error };
}

export function FileViewer({ loc, autoPlay = false }: { loc: Loc; autoPlay?: boolean }) {
  const [key, setKey] = useState(0);
  const [asText, setAsText] = useState(false);
  const { loaded, error } = useLoadedFile(loc, key);
  useEffect(() => setAsText(false), [loc.rootId, loc.path]);

  if (error) {
    return (
      <div class="viewer-message" role="alert" data-testid="viewer-error">
        {error}
      </div>
    );
  }
  if (!loaded) return <div class="viewer-message">Loading…</div>;
  const { file, entry } = loaded;
  const cat: Category = asText ? 'text' : categoryOf(entry.name);
  const custom = asText ? undefined : overrides[cat]; // "Open as text" on a binary stays read-only
  if (custom) return <>{custom({ loaded, loc, reload: () => setKey((k) => k + 1) })}</>;
  switch (cat) {
    case 'image':
      return <ImageView file={file} />;
    case 'video':
      return <VideoView file={file} loc={loc} autoPlay={autoPlay} />;
    case 'audio':
      return <AudioView file={file} loc={loc} />;
    case 'pdf':
      return <PdfView file={file} />;
    case 'markdown':
    case 'text':
      return <TextView file={file} language={asText ? null : undefined} />;
    default:
      return (
        <UnsupportedView file={file} entry={entry} loc={loc} onOpenAsText={() => setAsText(true)} />
      );
  }
}
