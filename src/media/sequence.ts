// Lightbox sequence (M-2): the images and videos of the folder, in the current sort order and filter.
import type { Entry } from '../providers/types';
import { categoryOf } from './types';

export function buildSequence(
  visible: readonly Entry[],
  opts: { includeAudio?: boolean } = {},
): Entry[] {
  return visible.filter((e) => {
    if (e.kind !== 'file') return false;
    const c = categoryOf(e.name);
    return c === 'image' || c === 'video' || (opts.includeAudio === true && c === 'audio');
  });
}

/** Next index for a step of `delta` (M-3); null when it would leave the sequence and wrap is off. */
export function stepIndex(
  index: number,
  delta: number,
  length: number,
  wrap: boolean,
): number | null {
  if (length === 0) return null;
  const next = index + delta;
  if (next >= 0 && next < length) return next;
  if (!wrap) return null;
  return ((next % length) + length) % length;
}

/** The indices worth keeping loaded around `center` (M-6, M-7): within ±radius, wrapping if enabled. */
export function windowIndices(
  center: number,
  length: number,
  radius: number,
  wrap: boolean,
): number[] {
  const out = new Set<number>();
  for (let d = -radius; d <= radius; d++) {
    const i = stepIndex(center, d, length, wrap);
    if (i !== null) out.add(i);
  }
  return [...out];
}
