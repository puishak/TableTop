// Selection and keyboard focus within the visible list (B-9).
import { signal, computed } from '@preact/signals';
import type { Entry } from '../providers/types';
import { onLocationChange, visible } from './location';

export const selected = signal<ReadonlySet<string>>(new Set());
export const focusIndex = signal(0);
let anchor = 0;

export const selectedEntries = computed(() =>
  visible.value.filter((e) => selected.value.has(e.path)),
);
export const focusedEntry = computed<Entry | undefined>(() => visible.value[focusIndex.value]);

onLocationChange((_loc, isRefresh) => {
  if (isRefresh) return;
  selected.value = new Set();
  focusIndex.value = 0;
  anchor = 0;
});

function clamp(i: number): number {
  const n = visible.value.length;
  return n === 0 ? 0 : Math.max(0, Math.min(n - 1, i));
}

function range(a: number, b: number): Set<string> {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  return new Set(visible.value.slice(lo, hi + 1).map((e) => e.path));
}

/** Mouse click on row i (B-9: click, Ctrl+click, Shift+click). */
export function clickRow(i: number, mods: { ctrl: boolean; shift: boolean }): void {
  const e = visible.value[i];
  if (!e) return;
  if (mods.shift) {
    const r = range(anchor, i);
    selected.value = mods.ctrl ? new Set([...selected.value, ...r]) : r;
  } else if (mods.ctrl) {
    const s = new Set(selected.value);
    if (s.has(e.path)) s.delete(e.path);
    else s.add(e.path);
    selected.value = s;
    anchor = i;
  } else {
    selected.value = new Set([e.path]);
    anchor = i;
  }
  focusIndex.value = i;
}

/** Arrow keys etc.: move focus; Shift extends the selection; Ctrl moves focus only. */
export function moveFocus(i: number, mods: { ctrl: boolean; shift: boolean }): void {
  const j = clamp(i);
  focusIndex.value = j;
  const e = visible.value[j];
  if (!e) return;
  if (mods.shift) selected.value = range(anchor, j);
  else if (!mods.ctrl) {
    selected.value = new Set([e.path]);
    anchor = j;
  }
}

/** Space toggles the focused item. */
export function toggleFocused(): void {
  const e = visible.value[focusIndex.value];
  if (!e) return;
  const s = new Set(selected.value);
  if (s.has(e.path)) s.delete(e.path);
  else s.add(e.path);
  selected.value = s;
  anchor = focusIndex.value;
}

export function selectAll(): void {
  selected.value = new Set(visible.value.map((e) => e.path));
}

export function clearSelection(): void {
  selected.value = new Set();
}

/** Selects one path (e.g. after creating or renaming it) and focuses it. */
export function selectPath(path: string): void {
  const i = visible.value.findIndex((e) => e.path === path);
  if (i < 0) return;
  selected.value = new Set([path]);
  focusIndex.value = i;
  anchor = i;
}

/** Keeps focus in range when the visible list shrinks (filtering). */
export function clampFocus(): void {
  focusIndex.value = clamp(focusIndex.value);
}
