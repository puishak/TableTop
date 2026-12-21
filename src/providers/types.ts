// Storage provider abstraction (spec §2.3). All UI code talks to this interface, never to FS Access handles.

export type EntryKind = 'file' | 'directory';

export interface Entry {
  name: string;
  path: string;
  kind: EntryKind;
  size?: number;
  lastModified?: number;
  mime?: string;
}

export interface RootInfo {
  id: string;
  name: string;
  provider: 'fsaccess' | 'native';
}

export interface Loc {
  rootId: string;
  path: string;
}

export type ConflictChoice = 'replace' | 'skip' | 'keepBoth';

export interface ConflictOpts {
  // Called for each name clash; the ops layer shows the F-7 dialog. applyToAll reuses the choice for later clashes.
  onConflict: (c: {
    src: Loc;
    dest: Loc;
    kind: EntryKind;
  }) => Promise<{ choice: ConflictChoice; applyToAll: boolean }>;
}

export type ProgressCb = (p: {
  bytesDone: number;
  bytesTotal?: number;
  currentPath: string;
  itemsDone: number;
  itemsTotal?: number;
}) => void;

export interface ProviderCapabilities {
  realTrash: boolean;
  openInOsApp: boolean;
  absolutePaths: boolean;
  watch: boolean;
  nativeMove: boolean;
}

export interface FileSystemProvider {
  listRoots(): Promise<RootInfo[]>;
  addRoot(): Promise<RootInfo>; // user gesture; opens picker
  removeRoot(rootId: string): Promise<void>;
  ensurePermission(rootId: string, mode: 'read' | 'readwrite'): Promise<boolean>;
  list(rootId: string, dirPath: string, signal?: AbortSignal): AsyncIterable<Entry>;
  /**
   * Optional fast path for first paint (§9.1; agent decision, spec §15). Yields every entry as soon as
   * its name and kind are known; size/lastModified may be missing. Full metadata for an entry arrives
   * through `onDetail(path, entry)` (or `null` if it vanished) before the iteration ends.
   */
  listProgressive?(
    rootId: string,
    dirPath: string,
    signal: AbortSignal | undefined,
    onDetail: (path: string, entry: Entry | null) => void,
  ): AsyncIterable<Entry>;
  stat(rootId: string, path: string): Promise<Entry>;
  readFile(rootId: string, path: string): Promise<File>;
  writeFile(
    rootId: string,
    path: string,
    data: Blob | string,
    opts?: { overwrite?: boolean },
  ): Promise<void>;
  createDirectory(rootId: string, path: string): Promise<void>;
  rename(rootId: string, path: string, newName: string): Promise<void>;
  copy(
    src: Loc,
    destDir: Loc,
    opts: ConflictOpts,
    progress?: ProgressCb,
    signal?: AbortSignal,
  ): Promise<void>;
  move(
    src: Loc,
    destDir: Loc,
    opts: ConflictOpts,
    progress?: ProgressCb,
    signal?: AbortSignal,
  ): Promise<void>;
  delete(rootId: string, path: string, opts: { permanent: boolean }): Promise<void>;
  capabilities(): ProviderCapabilities;
  watch?(rootId: string, dirPath: string, onChange: () => void): () => void;
}

/**
 * Test-only fault injection (spec §10.1 "throw mid-copy"). Providers call onChunk after each chunk of a
 * file copy is written; throwing from it makes the copy fail at that point.
 */
export interface FaultHooks {
  onChunk?(info: { srcPath: string; destPath: string; bytesWritten: number }): void;
}
