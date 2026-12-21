// Status bar (spec §4): item count, selection count and size, loading state.
import type { ComponentChildren } from 'preact';
import { visible, loading, entries } from '../state/location';
import { selectedEntries } from '../state/selection';
import { formatSize } from '../lib/format';

/** Slot for long-running operation progress (M5). */
let opsSlot: (() => ComponentChildren) | null = null;
export function setStatusOpsSlot(fn: () => ComponentChildren): void {
  opsSlot = fn;
}

export function StatusBar() {
  const sel = selectedEntries.value;
  const bytes = sel.reduce((n, e) => n + (e.kind === 'file' ? (e.size ?? 0) : 0), 0);
  const count = visible.value.length;
  return (
    <footer class="statusbar" data-testid="statusbar">
      <span data-testid="item-count" aria-live="polite">
        {loading.value
          ? `Loading… ${entries.value.length} items`
          : `${count} ${count === 1 ? 'item' : 'items'}`}
      </span>
      {sel.length > 0 && (
        <span data-testid="selection-info">
          {' · '}
          {sel.length} selected{bytes > 0 ? ` · ${formatSize(bytes)}` : ''}
        </span>
      )}
      <span class="status-ops">{opsSlot?.()}</span>
    </footer>
  );
}
