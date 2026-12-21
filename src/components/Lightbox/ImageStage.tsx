// Image view in the lightbox (M-5): fit by default; Z or double-click toggles 100%; wheel zoom around
// the cursor; drag to pan; R rotates the view only.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

export interface View {
  mode: 'fit' | 'zoom';
  scale: number;
  x: number;
  y: number;
  rot: number;
}
export const FIT: View = { mode: 'fit', scale: 1, x: 0, y: 0, rot: 0 };

const MIN = 0.05;
const MAX = 20;

export function ImageStage({
  url,
  name,
  view,
  setView,
  onMeta,
}: {
  url: string;
  name: string;
  view: View;
  setView: (f: (v: View) => View) => void;
  onMeta: (w: number, h: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const sideways = view.rot % 180 !== 0;
  const fit = nat
    ? Math.min(size.w / (sideways ? nat.h : nat.w), size.h / (sideways ? nat.w : nat.h), 1)
    : 1;
  const scale = view.mode === 'fit' ? fit : view.scale;
  const x = view.mode === 'fit' ? 0 : view.x;
  const y = view.mode === 'fit' ? 0 : view.y;

  const zoomAt = (factor: number, cx: number, cy: number) =>
    setView((v) => {
      const cur = v.mode === 'fit' ? fit : v.scale;
      const s = Math.min(MAX, Math.max(MIN, cur * factor));
      const ox = v.mode === 'fit' ? 0 : v.x;
      const oy = v.mode === 'fit' ? 0 : v.y;
      // Keep the point under the cursor fixed.
      return {
        ...v,
        mode: 'zoom',
        scale: s,
        x: cx - (cx - ox) * (s / cur),
        y: cy - (cy - oy) * (s / cur),
      };
    });

  return (
    <div
      class={`image-stage ${view.mode === 'zoom' ? 'zoomed' : ''}`}
      ref={box}
      data-testid="image-stage"
      data-zoom={view.mode === 'fit' ? 'fit' : String(Math.round(scale * 100))}
      data-rotation={String(view.rot)}
      onWheel={(e) => {
        e.preventDefault();
        const r = box.current!.getBoundingClientRect();
        zoomAt(
          Math.exp(-e.deltaY * 0.0015),
          e.clientX - r.left - r.width / 2,
          e.clientY - r.top - r.height / 2,
        );
      }}
      onDblClick={() =>
        setView((v) =>
          v.mode === 'fit' ? { ...v, mode: 'zoom', scale: 1, x: 0, y: 0 } : { ...FIT, rot: v.rot },
        )
      }
      onPointerDown={(e) => {
        if (view.mode !== 'zoom' || e.button !== 0) return;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <img
        src={url}
        alt={name}
        draggable={false}
        data-testid="image-view"
        onLoad={(e) => {
          const img = e.currentTarget as HTMLImageElement;
          setNat({ w: img.naturalWidth, h: img.naturalHeight });
          onMeta(img.naturalWidth, img.naturalHeight);
        }}
        style={
          nat
            ? {
                width: `${nat.w}px`,
                height: `${nat.h}px`,
                transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) rotate(${view.rot}deg) scale(${scale})`,
              }
            : { visibility: 'hidden' }
        }
      />
    </div>
  );
}
