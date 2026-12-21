// Rendered Markdown (MD-1, MD-3, MD-4, MD-5, MD-9, MD-10). The HTML is already sanitized by DOMPurify;
// images load through the provider as object URLs, links route through docNav.
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { Ref } from 'preact';
import type { Heading } from '../../markdown/outline';
import { classifyImage, classifyLink } from '../../markdown/resolve';
import { provider } from '../../app/services';
import { docNav, pendingAnchor } from '../viewers/nav';
import { ID_PREFIX } from '../../markdown/ids';
import { openInNewTab } from '../../app/open';

export interface MarkdownViewProps {
  html: string;
  meta: string | null;
  outline: Heading[];
  showOutline: boolean;
  rootId: string;
  mdPath: string;
  scrollRef?: Ref<HTMLDivElement>;
}

function scrollToId(container: HTMLElement, id: string): boolean {
  const el =
    container.querySelector(`[id="${CSS.escape(ID_PREFIX + id)}"]`) ??
    container.querySelector(`[id="${CSS.escape(id)}"]`);
  if (!el) return false;
  el.scrollIntoView({ block: 'start' });
  return true;
}

export function MarkdownView({
  html,
  meta,
  outline,
  showOutline,
  rootId,
  mdPath,
  scrollRef,
}: MarkdownViewProps) {
  const body = useRef<HTMLDivElement>(null);
  // Object URLs by path, reused across re-renders (split mode) and revoked on unmount.
  const urls = useRef(new Map<string, string | null>());
  useEffect(() => {
    const map = urls.current;
    return () => {
      for (const u of map.values()) if (u) URL.revokeObjectURL(u);
      map.clear();
    };
  }, [rootId, mdPath]);

  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    let live = true;
    for (const img of el.querySelectorAll<HTMLImageElement>('img[data-md-src]')) {
      const raw = img.getAttribute('data-md-src') ?? '';
      const src = classifyImage(raw, mdPath);
      const broken = (why: string) => {
        const span = document.createElement('span');
        span.className = 'broken-image';
        span.setAttribute('data-testid', 'broken-image');
        span.setAttribute('role', 'img');
        span.setAttribute('aria-label', `Missing image: ${raw}`);
        span.textContent = `🖼 ${raw} — ${why}`;
        img.replaceWith(span);
      };
      if (src.kind === 'blocked') broken(src.reason);
      else if (src.kind === 'data') img.src = src.url;
      else {
        const cached = urls.current.get(src.path);
        if (cached) img.src = cached;
        else if (cached === null) broken('not found');
        else
          void provider
            .readFile(rootId, src.path)
            .then((f) => {
              const u = URL.createObjectURL(f);
              if (!live) {
                URL.revokeObjectURL(u);
                return;
              }
              urls.current.set(src.path, u);
              img.src = u;
            })
            .catch(() => {
              urls.current.set(src.path, null);
              if (live && img.isConnected) broken('not found');
            });
      }
    }
    const a = pendingAnchor.value;
    if (a && scrollToId(el, a)) pendingAnchor.value = null;
    return () => {
      live = false;
    };
  }, [html, rootId, mdPath]);

  const onClick = (e: MouseEvent) => {
    const a = (e.target as Element).closest?.('a');
    if (!a || !body.current?.contains(a)) return;
    const href = a.getAttribute('href') ?? '';
    const t = classifyLink(href, mdPath);
    if (t.kind === 'external') return; // target=_blank rel=noopener noreferrer (set by the sanitizer)
    e.preventDefault();
    const newTab = e.ctrlKey || e.metaKey || e.button === 1;
    switch (t.kind) {
      case 'anchor':
        scrollToId(body.current, t.id);
        break;
      case 'markdown':
      case 'file':
        if (newTab) void openInNewTab({ rootId, path: t.path });
        else
          docNav().openFile({ rootId, path: t.path }, t.kind === 'markdown' ? t.hash : undefined);
        break;
      case 'folder':
        if (newTab) void openInNewTab({ rootId, path: t.path }, 'directory');
        else docNav().openFolder({ rootId, path: t.path });
        break;
      case 'invalid':
        break;
    }
  };

  return (
    <div class="md-layout">
      {showOutline && outline.length > 0 && (
        <nav class="md-outline" aria-label="Outline" data-testid="md-outline">
          <ul>
            {outline.map((h, i) => (
              <li key={i} style={{ paddingLeft: `${(h.level - 1) * 12}px` }}>
                <button
                  class="link-btn"
                  onClick={() =>
                    body.current && scrollToId(body.current, h.id.replace(ID_PREFIX, ''))
                  }
                >
                  {h.text}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <div class="md-scroll" ref={scrollRef} data-testid="md-scroll">
        <article class="markdown-body" data-testid="markdown-view">
          {meta !== null && (
            <details class="frontmatter" data-testid="frontmatter">
              <summary>Front matter</summary>
              <pre>{meta}</pre>
            </details>
          )}
          {/* Sanitized by DOMPurify in renderMarkdown(). */}
          <div
            ref={body}
            onClick={onClick}
            onAuxClick={onClick}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </article>
      </div>
    </div>
  );
}
