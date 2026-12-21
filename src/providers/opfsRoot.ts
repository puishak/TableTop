// OPFS-backed roots for development and tests (spec §10): navigator.storage.getDirectory() returns a
// real FileSystemDirectoryHandle, so no picker is needed.
import type { FsAccessProvider } from './FsAccessProvider';
import type { RootInfo } from './types';

/** A folder under the OPFS root. With `fresh`, any previous content is removed first. */
export async function opfsFolder(name: string, fresh = false): Promise<FileSystemDirectoryHandle> {
  const top = await navigator.storage.getDirectory();
  if (fresh) {
    try {
      await top.removeEntry(name, { recursive: true });
    } catch {
      /* not there yet */
    }
  }
  return top.getDirectoryHandle(name, { create: true });
}

/** Adds (or re-uses) an OPFS folder as a root of `provider`. */
export async function addOpfsRoot(
  provider: FsAccessProvider,
  folder: string,
  displayName = folder,
  fresh = false,
): Promise<RootInfo> {
  return provider.addRootHandle(await opfsFolder(folder, fresh), displayName);
}
