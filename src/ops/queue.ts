// Operation queue (spec §6): every mutating operation runs here, one at a time, with progress, cancel
// and a result toast.
import { signal } from '@preact/signals';
import { isFsError } from '../providers/errors';
import { errorMessage, showToast, type ToastAction } from './toasts';

export interface OpProgress {
  bytesDone: number;
  bytesTotal?: number;
  itemsDone: number;
  itemsTotal?: number;
  currentPath: string;
}

export interface Op {
  id: number;
  label: string;
  state: 'queued' | 'running';
  progress?: OpProgress;
  cancel(): void;
}

export interface OpContext {
  signal: AbortSignal;
  progress(p: OpProgress): void;
}

export interface OpResult {
  /** Toast shown on success (none when omitted). */
  message?: string;
  action?: ToastAction;
}

/** Queued and running operations, oldest first. */
export const ops = signal<Op[]>([]);
let seq = 0;
let tail: Promise<unknown> = Promise.resolve();

function update(id: number, patch: Partial<Op>): void {
  ops.value = ops.value.map((o) => (o.id === id ? { ...o, ...patch } : o));
}

/**
 * Runs `run` after the operations queued before it. Resolves with its value, or with undefined when it
 * failed or was cancelled (a toast says which; errors name the file and the reason).
 */
export function enqueue<T>(
  label: string,
  run: (ctx: OpContext) => Promise<T>,
  done?: (value: T) => OpResult | void,
): Promise<T | undefined> {
  const id = ++seq;
  const ac = new AbortController();
  ops.value = [...ops.value, { id, label, state: 'queued', cancel: () => ac.abort() }];
  const result = tail.then(async () => {
    if (ac.signal.aborted) {
      ops.value = ops.value.filter((o) => o.id !== id);
      showToast({ kind: 'info', message: `${label}: cancelled.` });
      return undefined;
    }
    update(id, { state: 'running' });
    let last = 0;
    try {
      const value = await run({
        signal: ac.signal,
        progress: (p) => {
          const now = Date.now();
          if (now - last < 100 && p.itemsDone !== p.itemsTotal) return; // throttle re-renders
          last = now;
          update(id, { progress: p });
        },
      });
      const r = done?.(value);
      if (r?.message) showToast({ kind: 'info', message: r.message, action: r.action });
      return value;
    } catch (e) {
      if (ac.signal.aborted || isFsError(e, 'Aborted'))
        showToast({ kind: 'info', message: `${label}: cancelled.` });
      else showToast({ kind: 'error', message: `${label} failed: ${errorMessage(e)}` });
      return undefined;
    } finally {
      ops.value = ops.value.filter((o) => o.id !== id);
    }
  });
  tail = result;
  return result;
}

/** Resolves when every queued operation has finished (tests, and the trash view). */
export function idle(): Promise<void> {
  return tail.then(() => undefined);
}
