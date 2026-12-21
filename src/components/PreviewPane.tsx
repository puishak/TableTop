// Preview pane (spec §4, toggle Alt+P): a quick look at the focused item (image, video poster frame,
// the first lines of text, rendered Markdown) plus its metadata. PDFs show their metadata only: without
// pdf.js there is no way to draw one page (spec §3 adds pdfjs-dist only if Chrome's viewer fails).
import { useEffect, useState } from 'preact/hooks';
import { current } from '../state/location';
import { focusedEntry, selectedEntries } from '../state/selection';
import { provider } from '../app/services';
import { categoryOf } from '../media/types';
import { formatDate, formatSize, typeLabel } from '../lib/format';
import type { Entry } from '../providers/types';
import { Thumb } from './Thumb';
import { entryIcon } from './icons';

const PREVIEW_PX = 480;
const TEXT_BYTES = 8 * 1024;
const DEBOUNCE_MS = 120;

function TextPreview({
  rootId,
  entry,
  markdown,
}: {
  rootId: string;
  entry: Entry;
  markdown: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setText(null);
    setHtml(null);
    provider
      .readFile(rootId, entry.path)
      .then((f) => f.slice(0, TEXT_BYTES).text())
      .then(async (t) => {
        if (!live) return;
        if (!markdown) return setText(t);
        const { renderMarkdown } = await import('../markdown/md');
        const r = await renderMarkdown(t);
        if (live) setHtml(r.html);
      })
      .catch(() => live && setText(''));
    return () => {
      live = false;
    };
  }, [rootId, entry.path, entry.lastModified, markdown]);
  if (html !== null)
    return (
      // Sanitized by DOMPurify in renderMarkdown(); relative images are not resolved in the preview.
      <div
        class="preview-md markdown-body"
        data-testid="preview-markdown"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  if (text === null) return <p class="preview-loading">Loading…</p>;
  return (
    <pre class="preview-text" data-testid="preview-text">
      {text}
      {(entry.size ?? 0) > TEXT_BYTES && '\n…'}
    </pre>
  );
}

export function PreviewPane() {
  const c = current.value;
  const sel = selectedEntries.value;
  const target = sel.length === 1 ? sel[0] : sel.length === 0 ? focusedEntry.value : undefined;
  // Debounced, so holding an arrow key doesn't start a read per row.
  const [shown, setShown] = useState<Entry | undefined>(target);
  useEffect(() => {
    const t = setTimeout(() => setShown(target), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [target?.path, target?.lastModified]);

  let body;
  if (!c) body = null;
  else if (sel.length > 1) {
    const bytes = sel.reduce((n, e) => n + (e.kind === 'file' ? (e.size ?? 0) : 0), 0);
    body = (
      <p class="preview-empty" data-testid="preview-multi">
        {sel.length} items selected{bytes ? ` · ${formatSize(bytes)}` : ''}
      </p>
    );
  } else if (!shown) body = <p class="preview-empty">Nothing selected.</p>;
  else {
    const cat = shown.kind === 'directory' ? 'folder' : categoryOf(shown.name);
    let visual;
    if (cat === 'image' || cat === 'video')
      visual = (
        <div class="preview-visual" data-testid="preview-visual">
          <Thumb rootId={c.rootId} entry={shown} px={PREVIEW_PX} />
        </div>
      );
    else if (cat === 'markdown' || cat === 'text')
      visual = <TextPreview rootId={c.rootId} entry={shown} markdown={cat === 'markdown'} />;
    else
      visual = (
        <div class="preview-visual preview-icon" aria-hidden="true">
          {entryIcon(shown)}
        </div>
      );
    body = (
      <>
        {visual}
        <dl class="props preview-meta">
          <dt>Name</dt>
          <dd data-testid="preview-name">{shown.name}</dd>
          <dt>Type</dt>
          <dd>{typeLabel(shown.name, shown.kind)}</dd>
          {shown.kind === 'file' && (
            <>
              <dt>Size</dt>
              <dd>{formatSize(shown.size)}</dd>
            </>
          )}
          {shown.lastModified !== undefined && (
            <>
              <dt>Modified</dt>
              <dd>{formatDate(shown.lastModified)}</dd>
            </>
          )}
        </dl>
      </>
    );
  }
  return (
    <aside class="preview-pane" aria-label="Preview" data-testid="preview-pane">
      {body}
    </aside>
  );
}
