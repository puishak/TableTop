// Promise-based modal dialogs (ARIA alertdialog). Used for unsaved changes (MD-6), external changes
// (MD-7), the new-file chooser (F-2) and, from M5, conflicts and confirmations.
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

export interface DialogButton {
  id: string;
  label: string;
  primary?: boolean;
  danger?: boolean;
}

export interface DialogOpts {
  title: string;
  message?: ComponentChildren;
  buttons: DialogButton[];
  /** Button id returned for Esc. */
  cancelId: string;
  /** Optional checkbox (e.g. "Apply to all"). */
  checkbox?: string;
  testId?: string;
}

export interface DialogResult {
  id: string;
  checked: boolean;
}

interface Pending extends DialogOpts {
  resolve: (r: DialogResult) => void;
}

const stack = signal<Pending[]>([]);

export function ask(opts: DialogOpts): Promise<DialogResult> {
  return new Promise((resolve) => {
    stack.value = [...stack.value, { ...opts, resolve }];
  });
}

export function dialogOpen(): boolean {
  return stack.value.length > 0;
}

let seq = 0;

function DialogView({ d }: { d: Pending }) {
  const [checked, setChecked] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [id] = useState(() => `dlg-${++seq}`);
  const prevFocus = useRef<Element | null>(null);
  useLayoutEffect(() => {
    prevFocus.current = document.activeElement;
    (
      box.current?.querySelector<HTMLElement>('button.primary') ??
      box.current?.querySelector<HTMLElement>('button')
    )?.focus();
  }, []);
  const done = (bid: string) => {
    stack.value = stack.value.filter((x) => x !== d);
    (prevFocus.current as HTMLElement | null)?.focus?.();
    d.resolve({ id: bid, checked });
  };
  return (
    <div class="dialog-backdrop" data-modal-open="true">
      <div
        class="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={d.message ? `${id}-m` : undefined}
        data-testid={d.testId ?? 'dialog'}
        ref={box}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            e.preventDefault();
            done(d.cancelId);
          } else if (e.key === 'Tab') {
            // Keep focus inside the dialog.
            const f = [...(box.current?.querySelectorAll<HTMLElement>('button, input') ?? [])];
            const i = f.indexOf(document.activeElement as HTMLElement);
            const n = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i + 1) % f.length;
            f[n]?.focus();
            e.preventDefault();
          }
        }}
      >
        <h2 id={`${id}-t`}>{d.title}</h2>
        {d.message && (
          <div id={`${id}-m`} class="dialog-message">
            {d.message}
          </div>
        )}
        {d.checkbox && (
          <label class="dialog-check">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked((e.target as HTMLInputElement).checked)}
            />{' '}
            {d.checkbox}
          </label>
        )}
        <div class="dialog-buttons">
          {d.buttons.map((b) => (
            <button
              key={b.id}
              class={b.primary ? 'primary' : b.danger ? 'danger' : ''}
              onClick={() => done(b.id)}
              data-id={b.id}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DialogHost() {
  const top = stack.value[stack.value.length - 1];
  return top ? <DialogView key={stack.value.length} d={top} /> : null;
}
