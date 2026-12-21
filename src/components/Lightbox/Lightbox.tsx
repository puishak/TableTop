// Media lightbox (spec §7.3): ← → over the folder's images and videos (M-2, M-3), video rules (M-4),
// zoom/pan/rotate (M-5), preloading (M-6), bounded object URLs (M-7), actions (M-9).
// Used in-app and by viewer.html (M-10).
import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Entry } from '../../providers/types';
import { provider } from '../../app/services';
import { categoryOf } from '../../media/types';
import { stepIndex, windowIndices } from '../../media/sequence';
import { UrlWindow } from '../../media/urlWindow';
import { settings } from '../../state/settings';
import { openInNewTab } from '../../app/open';
import { formatDate, formatSize } from '../../lib/format';
import { MediaError } from '../viewers/MediaError';
import { canPlay } from '../viewers/VideoView';
import { ImageStage, FIT, type View } from './ImageStage';
import './lightbox.css';

export interface LightboxProps {
  rootId: string;
  items: Entry[];
  index: number;
  /** Called after navigation (viewer.html keeps its URL in step). */
  onIndex?(i: number): void;
  /** Esc / close button. Omitted in viewer.html, where there is nothing to return to. */
  onClose?(i: number): void;
  /** Extra keys (M5: Delete, F2). Return true when handled. */
  onKey?(e: KeyboardEvent, item: Entry, index: number): boolean;
  /** Extra content (M6: filmstrip). */
  footer?: (index: number, go: (i: number) => void) => ComponentChildren;
}

const RADIUS = 2;
const SEEK = 5;
const FRAME = 1 / 30;

export function Lightbox({
  rootId,
  items,
  index: start,
  onIndex,
  onClose,
  onKey,
  footer,
}: LightboxProps) {
  const [index, setIndex] = useState(() => Math.max(0, Math.min(start, items.length - 1)));
  const [url, setUrl] = useState<string | null>(null);
  const [view, setView] = useState<View>(FIT);
  const [info, setInfo] = useState(false);
  const [meta, setMeta] = useState<{ w?: number; h?: number; duration?: number }>({});
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const wrap = settings.value.lightboxWrap;

  const win = useMemo(() => new UrlWindow((path) => provider.readFile(rootId, path)), [rootId]);
  useEffect(() => () => win.dispose(), [win]);

  // The sequence may change under us (M5 deletes); keep the index in range.
  const i = Math.min(index, items.length - 1);
  const item = items[i];
  const cat = item ? categoryOf(item.name) : 'unsupported';

  // Layout effects: run before paint, so no key press can arrive between "visible" and "listening".
  useLayoutEffect(() => {
    root.current?.focus();
    // A double-click's mousedown may move focus to the list underneath after we mount: take it back.
    const t = setTimeout(() => {
      const a = document.activeElement;
      if (root.current?.contains(a)) return;
      // Never take focus from a dialog or menu opened above the lightbox (rename, confirm).
      if (a?.closest('[role="alertdialog"], [role="menu"]')) return;
      root.current?.focus();
    }, 50);
    return () => clearTimeout(t);
  }, []);

  // The lightbox is modal: it owns the keyboard wherever focus is (a focused <video> torn down on
  // navigation leaves focus on <body>), except inside another dialog, menu or text field above it.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useLayoutEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as Element | null;
      const inside = !!t && !!root.current?.contains(t);
      if (
        !inside &&
        t?.closest?.(
          '[role="dialog"], [role="alertdialog"], [role="menu"], input, textarea, [contenteditable="true"]',
        )
      )
        return;
      keyRef.current(e);
    };
    document.addEventListener('keydown', h, true);
    return () => document.removeEventListener('keydown', h, true);
  }, []);

  // Load the current item; preload neighbouring images; revoke URLs beyond ±2 (M-6, M-7).
  useEffect(() => {
    if (!item) return;
    let live = true;
    setUrl(null);
    setView(FIT);
    setMeta({});
    // Drop URLs beyond ±2 first; loads that finish after the window moved on are revoked (M-7).
    const keep = windowIndices(i, items.length, RADIUS, wrap);
    win.retain(keep.map((k) => items[k]!.path));
    win
      .get(item.path)
      .then((u) => live && setUrl(u))
      .catch(() => {});
    for (const d of [1, -1]) {
      const n = stepIndex(i, d, items.length, wrap);
      const e = n === null ? undefined : items[n];
      if (e && categoryOf(e.name) === 'image') {
        void win
          .get(e.path)
          .then((u) => {
            const img = new Image();
            img.src = u;
            return img.decode();
          })
          .catch(() => {});
      }
    }
    onIndex?.(i);
    if (document.activeElement === document.body) root.current?.focus();
    return () => {
      live = false;
    };
  }, [item?.path, items.length, wrap]);

  if (!item) return null;

  const go = (n: number | null) => {
    if (n !== null && n !== i) setIndex(n);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const v = video.current;
    if (onKey?.(e, item, i)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const ctrl = e.ctrlKey || e.metaKey;
    let handled = true;
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowLeft': {
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        if (e.shiftKey) {
          if (v) v.currentTime = Math.max(0, v.currentTime + dir * SEEK);
        } else go(stepIndex(i, dir, items.length, wrap));
        break;
      }
      case 'Home':
        go(0);
        break;
      case 'End':
        go(items.length - 1);
        break;
      case ' ':
        if (v) void (v.paused ? v.play().catch(() => {}) : v.pause());
        break;
      case ',':
      case '.':
        if (v) {
          v.pause();
          v.currentTime = Math.max(0, v.currentTime + (e.key === '.' ? FRAME : -FRAME));
        }
        break;
      case 'z':
      case 'Z':
        if (cat === 'image')
          setView((w) =>
            w.mode === 'fit'
              ? { ...w, mode: 'zoom', scale: 1, x: 0, y: 0 }
              : { ...FIT, rot: w.rot },
          );
        break;
      case 'r':
      case 'R':
        if (cat === 'image' && !ctrl) setView((w) => ({ ...w, rot: (w.rot + 90) % 360 }));
        else handled = false;
        break;
      case 'i':
      case 'I':
        setInfo((x) => !x);
        break;
      case 'f':
      case 'F':
        if (ctrl) handled = false;
        else if (document.fullscreenElement) void document.exitFullscreen();
        else void root.current?.requestFullscreen().catch(() => {});
        break;
      case 'Enter':
        if (ctrl) void openInNewTab({ rootId, path: item.path });
        else handled = false;
        break;
      case 'Escape':
        if (onClose) onClose(i);
        else handled = false;
        break;
      default:
        handled = false;
    }
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  keyRef.current = onKeyDown;

  const prev = stepIndex(i, -1, items.length, wrap);
  const next = stepIndex(i, 1, items.length, wrap);

  return (
    <div
      class="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`${item.name}, ${i + 1} of ${items.length}`}
      data-modal-open="true"
      data-testid="lightbox"
      tabIndex={-1}
      ref={root}
    >
      <div class="lb-bar">
        {onClose && (
          <button
            class="icon-btn"
            aria-label="Close"
            title="Close (Esc)"
            onClick={() => onClose(i)}
          >
            ✕
          </button>
        )}
        <span class="lb-name" data-testid="lightbox-name">
          {item.name}
        </span>
        <span class="lb-counter" data-testid="lightbox-counter">
          {i + 1} / {items.length}
        </span>
        <span class="spacer-flex" />
        <button
          class="icon-btn"
          aria-label="Info"
          aria-pressed={info}
          title="Info (I)"
          onClick={() => setInfo((x) => !x)}
        >
          ⓘ
        </button>
        <button
          class="icon-btn"
          aria-label="Fullscreen"
          title="Fullscreen (F)"
          onClick={() => void root.current?.requestFullscreen().catch(() => {})}
        >
          ⛶
        </button>
        <button
          class="icon-btn"
          aria-label="Open in new tab"
          title="Open in new tab (Ctrl+Enter)"
          onClick={() => void openInNewTab({ rootId, path: item.path })}
        >
          ↗
        </button>
      </div>
      <div class="lb-main">
        <button
          class="lb-nav prev"
          aria-label="Previous"
          disabled={prev === null}
          onClick={() => go(prev)}
        >
          ‹
        </button>
        <div class="lb-stage">
          {cat === 'image' && url && (
            <ImageStage
              key={item.path}
              url={url}
              name={item.name}
              view={view}
              setView={setView}
              onMeta={(w, h) => setMeta({ w, h })}
            />
          )}
          {cat === 'video' && url && (
            <LightboxVideo
              key={item.path}
              url={url}
              item={item}
              rootId={rootId}
              videoRef={video}
              onMeta={(d, w, h) => setMeta({ duration: d, w, h })}
            />
          )}
          {cat === 'audio' && url && (
            <audio
              key={item.path}
              src={url}
              controls
              autoPlay={settings.value.videoAutoplay}
              data-testid="audio-view"
            />
          )}
        </div>
        <button
          class="lb-nav next"
          aria-label="Next"
          disabled={next === null}
          onClick={() => go(next)}
        >
          ›
        </button>
        {info && (
          <aside class="lb-info" data-testid="lightbox-info" aria-label="Info">
            <dl>
              <dt>Name</dt>
              <dd>{item.name}</dd>
              <dt>Path</dt>
              <dd>{item.path}</dd>
              <dt>Size</dt>
              <dd>{formatSize(item.size)}</dd>
              <dt>Modified</dt>
              <dd>{formatDate(item.lastModified)}</dd>
              {meta.w !== undefined && (
                <>
                  <dt>Dimensions</dt>
                  <dd>
                    {meta.w} × {meta.h}
                  </dd>
                </>
              )}
              {meta.duration !== undefined && Number.isFinite(meta.duration) && (
                <>
                  <dt>Duration</dt>
                  <dd>{meta.duration.toFixed(1)} s</dd>
                </>
              )}
            </dl>
          </aside>
        )}
      </div>
      {footer?.(i, (n) => go(n))}
    </div>
  );
}

function LightboxVideo({
  url,
  item,
  rootId,
  videoRef,
  onMeta,
}: {
  url: string;
  item: Entry;
  rootId: string;
  videoRef: RefObject<HTMLVideoElement | null>;
  onMeta: (duration: number, w: number, h: number) => void;
}) {
  const [failed, setFailed] = useState(() => !canPlay(item.name));
  // M-4: leaving a video pauses it and frees the element.
  useEffect(() => {
    const el = videoRef.current;
    return () => {
      if (!el) return;
      el.pause();
      el.removeAttribute('src');
      el.load();
    };
  }, []);
  if (failed) return <MediaError loc={{ rootId, path: item.path }} />;
  return (
    <video
      ref={videoRef}
      src={url}
      controls
      preload="metadata"
      data-testid="video-view"
      onLoadedMetadata={(e) => {
        const el = e.currentTarget as HTMLVideoElement;
        onMeta(el.duration, el.videoWidth, el.videoHeight);
        if (settings.value.videoAutoplay) void el.play().catch(() => {});
      }}
      onError={() => setFailed(true)}
    />
  );
}
