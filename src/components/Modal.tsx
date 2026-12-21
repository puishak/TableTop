// A modal dialog shell (ARIA dialog, focus trap, Esc closes, focus returns where it was).
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

let seq = 0;

export function Modal({
  title,
  onClose,
  testId,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  testId: string;
  children: ComponentChildren;
  wide?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const id = useRef(`modal-${++seq}`).current;
  useLayoutEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    (box.current?.querySelector<HTMLElement>('[data-autofocus]') ?? box.current)?.focus();
    return () => {
      // The opener may be gone (a context-menu item): fall back to the file list.
      if (prev && prev !== document.body && prev.isConnected) prev.focus();
      else document.querySelector<HTMLElement>('[data-testid="file-list"]')?.focus();
    };
  }, []);
  // If the focused control disappears (a button replaced by progress), focus falls to <body>: Esc must
  // still close the dialog.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useLayoutEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const a = document.activeElement;
      if (a && a !== document.body) return;
      e.preventDefault();
      closeRef.current();
    };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, []);
  return (
    <div
      class="dialog-backdrop"
      data-modal-open="true"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        class={`dialog modal ${wide ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        tabIndex={-1}
        data-testid={testId}
        ref={box}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          } else if (e.key === 'Tab') {
            const f = [
              ...(box.current?.querySelectorAll<HTMLElement>(
                'button:not(:disabled), input, select, textarea, [tabindex="0"]',
              ) ?? []),
            ];
            if (f.length === 0) return;
            const i = f.indexOf(document.activeElement as HTMLElement);
            const n = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i + 1) % f.length;
            f[n]?.focus();
            e.preventDefault();
          }
        }}
      >
        <div class="modal-head">
          <h2 id={`${id}-t`}>{title}</h2>
          <button class="icon-btn" aria-label="Close" onClick={onClose} data-testid="modal-close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
