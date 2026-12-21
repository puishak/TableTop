// Text/code viewer with lazy highlighting (spec §7.2). Editing arrives with the editor in M4.
import { useEffect, useState } from 'preact/hooks';
import { loadText, type TextLoad } from '../../media/textLimits';
import { languageOf } from '../../media/types';
import { highlight } from '../../lib/highlight';
import { formatSize } from '../../lib/format';

export function TextNotices({ t, size }: { t: TextLoad; size: number }) {
  return (
    <>
      {t.truncated && (
        <div class="notice" role="status" data-testid="truncated-notice">
          This file is {formatSize(size)}. Showing the first 1 MB only, read-only.
        </div>
      )}
      {t.readOnly && !t.truncated && (
        <div class="notice" role="status" data-testid="readonly-notice">
          This file is larger than 5 MB, so it opens read-only.
        </div>
      )}
    </>
  );
}

/** Text with lazy, sanitized syntax highlighting. */
export function HighlightedText({ text, language }: { text: string; language: string | null }) {
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setHtml(null);
    void highlight(text, language).then((h) => live && setHtml(h));
    return () => {
      live = false;
    };
  }, [text, language]);
  return html !== null ? (
    // Sanitized by DOMPurify in highlight().
    <pre class="code hljs" data-testid="text-view" data-highlighted="true">
      <code dangerouslySetInnerHTML={{ __html: html }} />
    </pre>
  ) : (
    <pre class="code" data-testid="text-view">
      <code>{text}</code>
    </pre>
  );
}

export function TextView({ file, language }: { file: File; language?: string | null }) {
  const [t, setT] = useState<TextLoad | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setT(null);
    setHtml(null);
    void loadText(file).then(async (r) => {
      if (!live) return;
      setT(r);
      const h = await highlight(r.text, language === undefined ? languageOf(file.name) : language);
      if (live) setHtml(h);
    });
    return () => {
      live = false;
    };
  }, [file, language]);
  if (!t) return <div class="viewer-message">Loading…</div>;
  return (
    <div class="text-view">
      <TextNotices t={t} size={file.size} />
      {html !== null ? (
        // Sanitized by DOMPurify in highlight().
        <pre class="code hljs" data-testid="text-view" data-highlighted="true">
          <code dangerouslySetInnerHTML={{ __html: html }} />
        </pre>
      ) : (
        <pre class="code" data-testid="text-view">
          <code>{t.text}</code>
        </pre>
      )}
    </div>
  );
}
