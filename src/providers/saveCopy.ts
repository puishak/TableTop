// "Save a copy…" (F-12): writes a file chosen through showSaveFilePicker. Picker code lives in
// src/providers (CLAUDE.md rule 1); the bytes come from the provider interface and are streamed.
import { toFsError } from './errors';
import type { FileSystemProvider } from './types';
import { basename } from '../lib/paths';

/** Resolves false when the user cancels the picker. */
export async function saveCopy(
  provider: FileSystemProvider,
  rootId: string,
  path: string,
): Promise<boolean> {
  if (typeof window.showSaveFilePicker !== 'function') return false;
  let handle: FileSystemFileHandle;
  try {
    handle = await window.showSaveFilePicker({ suggestedName: basename(path) });
  } catch (e) {
    if ((e as { name?: string }).name === 'AbortError') return false;
    throw toFsError(e, path);
  }
  const file = await provider.readFile(rootId, path);
  const writable = await handle.createWritable();
  try {
    await file.stream().pipeTo(writable); // closes (commits) on success, aborts on error
  } catch (e) {
    throw toFsError(e, path);
  }
  return true;
}

export function canSaveCopy(): boolean {
  return typeof window.showSaveFilePicker === 'function';
}
