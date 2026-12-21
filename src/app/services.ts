// The app's single FileSystemProvider instance (spec §2.3). UI code imports the interface only.
import { FsAccessProvider } from '../providers/FsAccessProvider';
import type { FileSystemProvider } from '../providers/types';

const fsAccess = new FsAccessProvider();
export const provider: FileSystemProvider = fsAccess;

/** Dev/E2E-only access to provider internals (OPFS demo roots, simulated permission loss). */
export function devProvider(): FsAccessProvider {
  return fsAccess;
}
