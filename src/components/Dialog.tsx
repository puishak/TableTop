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
  /** Optional text field (rename in the lightbox). `validate` returns an error message or null. */
  input?: {
    label: string;
    value: string;
    /** Characters [0, select) are selected initially (the name without its extension). */
    select?: number;
    validate?(v: string): string | null;
  };
  testId?: string;
}

export interface DialogResult {
  id: string;
  checked: boolean;
  /** The text field's value, when there is one. */
  value?: string;
}

interface Pending extends DialogOpts {
  key: number;
  resolve: (r: DialogResult) => void;
}

const stack = signal<Pending[]>([]);

let keys = 0;
export function ask(opts: DialogOpts): Promise<DialogResult> {
  return new Promise((resolve) => {
    stack.value = [...stack.value, { ...opts, key: ++keys, resolve }];
  });
}

export function dialogOpen(): boolean {
  return stack.value.length > 0;
}

let seq = 0;

function DialogView({ d }: { d: Pending }) {
  const [checked, setChecked] = useState(false);
  const [value, setValue] = useState(d.input?.value ?? '');
  const [invalid, setInvalid] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [id] = useState(() => `dlg-${++seq}`);
  const prevFocus = useRef<Element | null>(null);
  useLayoutEffect(() => {
    prevFocus.current = document.activeElement;
    if (field.current) {
      field.current.focus();
      field.current.setSelectionRange(0, d.input?.select ?? field.current.value.length);
      return;
    }
    (
      box.current?.querySelector<HTMLElement>('button.primary') ??
      box.current?.querySelector<HTMLElement>('button')
    )?.focus();
  }, []);
  const done = (bid: string) => {
    const primary = d.buttons.find((b) => b.primary)?.id;
    if (d.input && bid === primary) {
      const err = d.input.validate?.(value) ?? null;
      if (err) {
        setInvalid(err);
        field.current?.focus();
        return;
      }
    }
    stack.value = stack.value.filter((x) => x !== d);
    (prevFocus.current as HTMLElement | null)?.focus?.();
    d.resolve({ id: bid, checked, ...(d.input ? { value } : {}) });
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
        {d.input && (
          <label class="dialog-field">
            {d.input.label}
            <input
              ref={field}
              type="text"
              value={value}
              aria-invalid={invalid ? true : undefined}
              aria-describedby={invalid ? `${id}-e` : undefined}
              data-testid="dialog-input"
              onInput={(e) => {
                setValue((e.target as HTMLInputElement).value);
                setInvalid(null);
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                const primary = d.buttons.find((b) => b.primary)?.id;
                if (primary) done(primary);
              }}
            />
            {invalid && (
              <span id={`${id}-e`} class="field-error" role="alert">
                {invalid}
              </span>
            )}
          </label>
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
  // One component per dialog: state (checkbox, field) never carries over to the next one.
  return top ? <DialogView key={top.key} d={top} /> : null;
}
