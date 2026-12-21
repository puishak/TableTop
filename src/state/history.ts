// Hash router and back/forward history (B-8, B-13). Uses the browser history, so browser back/forward
// and reload work; history.state.idx tracks the position to enable the toolbar buttons.
import { signal } from '@preact/signals';
import type { Loc } from '../providers/types';
import { dirname } from '../lib/paths';
import { current, load, sameLoc } from './location';
import { hashToLoc, locToHash } from './route';

const MAX_KEY = 'tabletop:histMax';
const idx = signal(0);
const max = signal(0);
export const canBack = signal(false);
export const canForward = signal(false);

function sync() {
  canBack.value = idx.value > 0;
  canForward.value = idx.value < max.value;
}

function stateIdx(): number {
  const s = history.state as { idx?: number } | null;
  return typeof s?.idx === 'number' ? s.idx : 0;
}

/** Location from the URL hash, or null. */
export function locFromUrl(): Loc | null {
  return hashToLoc(location.hash);
}

export function initHistory(onUnknown: (loc: Loc | null) => void): void {
  if (typeof (history.state as { idx?: number } | null)?.idx !== 'number') {
    history.replaceState({ idx: 0 }, '');
  }
  idx.value = stateIdx();
  max.value = Math.max(idx.value, Number(sessionStorage.getItem(MAX_KEY) ?? 0));
  sync();
  const onPop = () => {
    idx.value = stateIdx();
    sync();
    const loc = locFromUrl();
    if (!loc) return onUnknown(null);
    if (!sameLoc(loc, current.value)) onUnknown(loc);
  };
  window.addEventListener('popstate', onPop);
}

/** Opens a folder, adding a history entry (no entry when it is already the current folder). */
export function navigate(loc: Loc, opts: { replace?: boolean } = {}): Promise<void> {
  if (sameLoc(loc, current.value)) return load(loc);
  const hash = locToHash(loc);
  if (opts.replace || !current.value) {
    history.replaceState({ idx: idx.value }, '', hash);
  } else {
    idx.value++;
    max.value = idx.value;
    sessionStorage.setItem(MAX_KEY, String(max.value));
    history.pushState({ idx: idx.value }, '', hash);
  }
  sync();
  return load(loc);
}

export function back(): void {
  if (canBack.value) history.back();
}
export function forward(): void {
  if (canForward.value) history.forward();
}
export function up(): void {
  const c = current.value;
  if (c && c.path !== '') void navigate({ rootId: c.rootId, path: dirname(c.path) });
}
