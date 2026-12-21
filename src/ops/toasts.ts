// Result toasts (spec §6): success, errors that name the file and the reason, and "Undo" for trash moves.
import { signal } from '@preact/signals';

export interface ToastAction {
  label: string;
  run(): void | Promise<void>;
}

export interface Toast {
  id: number;
  message: string;
  kind: 'info' | 'error';
  action?: ToastAction;
}

export const toasts = signal<Toast[]>([]);
let seq = 0;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

/** Undo toasts stay 8 s (F-8); errors a little longer, so they can be read. */
export const UNDO_MS = 8000;

export function showToast(t: Omit<Toast, 'id'>, ms = t.kind === 'error' ? 10000 : 5000): number {
  const id = ++seq;
  toasts.value = [...toasts.value.slice(-4), { ...t, id }];
  timers.set(
    id,
    setTimeout(() => dismissToast(id), t.action ? Math.max(ms, UNDO_MS) : ms),
  );
  return id;
}

export function dismissToast(id: number): void {
  const t = timers.get(id);
  if (t) clearTimeout(t);
  timers.delete(id);
  toasts.value = toasts.value.filter((x) => x.id !== id);
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
