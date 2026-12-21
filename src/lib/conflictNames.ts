// De-duplicated names for "Keep both" (F-7), "New folder (2)" (F-1) and "name (copy).ext" (F-11).
import { splitExt } from './paths';

/** Strips an existing " (n)" suffix so "a (2).txt" → base "a". */
function stripCounter(stem: string): string {
  return stem.replace(/ \(\d+\)$/, '');
}

/**
 * First free name among "name.ext", "name (2).ext", "name (3).ext", … `taken` is compared
 * case-insensitively, because Windows file systems are case-insensitive.
 */
export function uniqueName(name: string, taken: Iterable<string>, isDir = false): string {
  const set = new Set([...taken].map((t) => t.toLowerCase()));
  if (!set.has(name.toLowerCase())) return name;
  const [stem, ext] = isDir ? [name, ''] : splitExt(name);
  const base = stripCounter(stem);
  for (let n = 2; ; n++) {
    const candidate = `${base} (${n})${ext}`;
    if (!set.has(candidate.toLowerCase())) return candidate;
  }
}

/** "name (copy).ext", then "name (copy 2).ext", … (F-11). */
export function copyName(name: string, taken: Iterable<string>, isDir = false): string {
  const set = new Set([...taken].map((t) => t.toLowerCase()));
  const [stem, ext] = isDir ? [name, ''] : splitExt(name);
  const first = `${stem} (copy)${ext}`;
  if (!set.has(first.toLowerCase())) return first;
  for (let n = 2; ; n++) {
    const candidate = `${stem} (copy ${n})${ext}`;
    if (!set.has(candidate.toLowerCase())) return candidate;
  }
}
