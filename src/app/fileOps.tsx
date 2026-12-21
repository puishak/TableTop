// File operations wiring (spec §6): keyboard shortcuts, context menu, drag and drop, the conflict and
// confirm dialogs, progress in the status bar, and the lightbox's Delete/F2 (M-9). The operations
// themselves live in src/ops and go through the provider interface only.
import type { ConflictChoice, Entry, Loc } from '../providers/types';
import { provider } from './services';
import { current, entries, filter, refresh } from '../state/location';
import {
  clampFocus,
  clickRow,
  focusedEntry,
  selected,
  selectedEntries,
  selectPath,
} from '../state/selection';
import { renaming, startRename } from '../state/rename';
import { rootById } from '../state/roots';
import { ask } from '../components/Dialog';
import { addMenuItems, openEntryMenu } from '../components/ContextMenu';
import { setRowExtras } from '../components/FileList';
import { setCrumbProps } from '../components/Breadcrumb';
import { setStatusOpsSlot } from '../components/StatusBar';
import { lightbox, lightboxExtras } from '../components/Lightbox/LightboxHost';
import { addGlobalKeys, modalOpen } from './keys';
import { focusList } from './actions';
import { newFileHooks, newTextFile } from './newFile';
import { renameError } from './rename';
import { clipboard, isCut, setClipboard } from '../ops/clipboard';
import { transferItems, duplicateItems } from '../ops/copyMove';
import { enqueue, ops } from '../ops/queue';
import { errorMessage, showToast } from '../ops/toasts';
import { isInTrash, trashItems, undoTrash, type TrashBatch } from '../ops/trash';
import { importDropped } from '../ops/importDrop';
import type { AskConflict } from '../ops/conflicts';
import { hasOsFiles, readDropped } from '../providers/dropped';
import { basename, dirname, isWithin, join, splitExt } from '../lib/paths';
import { uniqueName } from '../lib/conflictNames';
import { formatSize } from '../lib/format';

// ---------- dialogs ----------

function folderLabel(loc: Loc): string {
  const d = dirname(loc.path);
  return d ? `"${d}"` : `“${rootById(loc.rootId)?.info.name ?? 'the root folder'}”`;
}

/** F-7: Replace / Skip / Keep both, plus "Apply to all". Keep both is the safe default (Enter). */
export const askConflict: AskConflict = async (q) => {
  const dir = q.kind === 'directory';
  const r = await ask({
    title: dir ? 'Folder already exists' : 'File already exists',
    message: (
      <>
        “{basename(q.dest.path)}” already exists in {folderLabel(q.dest)}.
        {dir && ' Replace merges the folders: files inside are resolved one by one.'}
      </>
    ),
    buttons: [
      { id: 'replace', label: dir ? 'Merge' : 'Replace' },
      { id: 'skip', label: 'Skip' },
      { id: 'keepBoth', label: 'Keep both', primary: true },
      { id: 'cancel', label: 'Cancel' },
    ],
    cancelId: 'cancel',
    checkbox: 'Apply to all',
    testId: 'conflict-dialog',
  });
  if (r.id === 'cancel') return null;
  return { choice: r.id as ConflictChoice, applyToAll: r.checked };
};

function what(items: { name: string }[]): string {
  const one = items.length === 1 ? items[0] : undefined;
  return one ? `“${one.name}”` : `${items.length} items`;
}

// ---------- commands ----------

/** The selection, or the focused item when nothing is selected. */
function targets(): Entry[] {
  if (selectedEntries.value.length) return selectedEntries.value;
  return focusedEntry.value ? [focusedEntry.value] : [];
}

function locs(items: Entry[]): Loc[] {
  const c = current.value;
  return c ? items.map((e) => ({ rootId: c.rootId, path: e.path })) : [];
}

/** After items left the list: keep focus in range and select the item now under it. */
function afterRemoval(): void {
  clampFocus();
  const e = focusedEntry.value;
  selected.value = new Set(e ? [e.path] : []);
}

export function copySelection(mode: 'copy' | 'cut', items = targets()): void {
  if (items.length) setClipboard(mode, locs(items));
}

export async function paste(dest: Loc | null = current.value): Promise<void> {
  const clip = clipboard.value;
  if (!clip || !dest) return;
  const ok = await transferItems(
    provider,
    clip.mode === 'cut' ? 'move' : 'copy',
    clip.items,
    dest,
    askConflict,
  );
  if (ok && clip.mode === 'cut') clipboard.value = null;
  await refresh();
}

async function undo(b: TrashBatch): Promise<void> {
  await enqueue(
    `Restore ${what(b.items.map((i) => ({ name: basename(i.originalPath) })))}`,
    () => undoTrash(provider, b, askConflict),
    (paths) => ({
      message: `Restored ${paths.length === 1 ? `“${basename(paths[0]!)}”` : `${paths.length} items`}.`,
    }),
  );
  await refresh();
}

/** F-8: Delete moves to the app trash (no confirmation), with an 8 s undo toast. */
export async function deleteItems(items = targets()): Promise<TrashBatch | undefined> {
  const c = current.value;
  if (!c || !items.length) return;
  if (items.some((e) => isInTrash(e.path))) {
    await deletePermanently(items);
    return;
  }
  if (provider.capabilities().realTrash) {
    await enqueue(
      `Delete ${what(items)}`,
      async () => {
        for (const e of items) await provider.delete(c.rootId, e.path, { permanent: false });
      },
      () => ({ message: `Moved ${what(items)} to the trash.` }),
    );
    await refresh();
    afterRemoval();
    return;
  }
  const label = what(items);
  const batch = await enqueue(
    `Move ${label} to the trash`,
    ({ signal }) =>
      trashItems(
        provider,
        c.rootId,
        items.map((e) => e.path),
        signal,
      ),
    (b) => ({
      message: `Moved ${label} to the trash.`,
      action: { label: 'Undo', run: () => undo(b) },
    }),
  );
  await refresh();
  afterRemoval();
  return batch;
}

/** F-10: Shift+Delete, after a confirmation that says it cannot be undone. */
export async function deletePermanently(items = targets()): Promise<boolean> {
  const c = current.value;
  if (!c || !items.length) return false;
  const label = what(items);
  const r = await ask({
    title: 'Delete permanently?',
    message: `${label} will be deleted permanently (${items.length} ${items.length === 1 ? 'item' : 'items'}). This cannot be undone.`,
    buttons: [
      { id: 'delete', label: 'Delete', danger: true },
      { id: 'cancel', label: 'Cancel', primary: true },
    ],
    cancelId: 'cancel',
    testId: 'confirm-delete',
  });
  if (r.id !== 'delete') return false;
  const done = await enqueue(
    `Delete ${label}`,
    async ({ signal }) => {
      for (const e of items) {
        if (signal.aborted) break;
        await provider.delete(c.rootId, e.path, { permanent: true });
      }
      return true;
    },
    () => ({ message: `Deleted ${label}.` }),
  );
  await refresh();
  afterRemoval();
  return done === true;
}

export async function duplicate(items = targets()): Promise<void> {
  const c = current.value;
  if (!c || !items.length) return;
  const made = await duplicateItems(provider, c, items);
  await refresh();
  if (made[0]) selectPath(made[0]);
}

export function renameEntry(e: Entry | undefined = focusedEntry.value): void {
  if (!e) return;
  selectPath(e.path);
  // After a menu closes it hands focus back to the list; start once that has happened.
  setTimeout(() => void startRename(e.path), 30);
}

export async function copyPath(path: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(path);
    showToast({ kind: 'info', message: `Copied “${path}”.` });
  } catch (e) {
    showToast({ kind: 'error', message: `Could not copy the path: ${errorMessage(e)}` });
  }
}

/** F-1: "New folder" (de-duplicated), then inline rename. */
export async function newFolder(): Promise<void> {
  const c = current.value;
  if (!c) return;
  const name = uniqueName(
    'New folder',
    entries.value.map((e) => e.name),
    true,
  );
  const path = join(c.path, name);
  try {
    await provider.createDirectory(c.rootId, path);
  } catch (e) {
    showToast({ kind: 'error', message: `Could not create “${name}”: ${errorMessage(e)}` });
    return;
  }
  filter.value = '';
  await refresh();
  selectPath(path);
  await startRename(path);
}

// F-2: the new text file is renamed inline before it opens in the editor.
newFileHooks.afterCreate = async (path) => {
  filter.value = '';
  selectPath(path);
  return startRename(path);
};

// ---------- keyboard ----------

function inTextField(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
}

addGlobalKeys((e) => {
  if (!(e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyN')) return false;
  if (modalOpen() || inTextField(e.target) || !current.value) return false;
  void newFolder();
  return true;
});

function listKeys(ev: KeyboardEvent): boolean {
  const ctrl = ev.ctrlKey || ev.metaKey;
  const k = ev.key.toLowerCase();
  let handled = true;
  if (ev.key === 'F2' && !ctrl && !ev.altKey && !ev.shiftKey) renameEntry();
  else if (ev.key === 'Delete' && ev.shiftKey && !ctrl && !ev.altKey) void deletePermanently();
  else if (ev.key === 'Delete' && !ctrl && !ev.altKey) void deleteItems();
  else if (ctrl && !ev.altKey && !ev.shiftKey && k === 'c') copySelection('copy');
  else if (ctrl && !ev.altKey && !ev.shiftKey && k === 'x') copySelection('cut');
  else if (ctrl && !ev.altKey && !ev.shiftKey && k === 'v') void paste();
  else if (ctrl && !ev.altKey && !ev.shiftKey && k === 'd') void duplicate();
  else handled = false;
  if (handled) {
    ev.preventDefault();
    ev.stopPropagation();
  }
  return handled;
}

// ---------- drag and drop (F-5, F-6) ----------

const MIME = 'application/x-tabletop-items';
interface Drag {
  rootId: string;
  paths: string[];
}
let dragging: Drag | null = null;

function internalDrag(dt: DataTransfer | null): boolean {
  return !!dt && Array.from(dt.types).includes(MIME);
}

/** move / copy for an internal drag, 'import' for OS files, null when this target can't take it. */
function dropMode(ev: DragEvent, dest: Loc): 'move' | 'copy' | 'import' | null {
  if (internalDrag(ev.dataTransfer)) {
    // From another tab we can't see the items until the drop: copy, as across roots.
    if (!dragging) return 'copy';
    const d = dragging;
    const sameRoot = d.rootId === dest.rootId;
    if (sameRoot && d.paths.some((p) => isWithin(dest.path, p))) return null; // into itself
    const copy = ev.ctrlKey || ev.metaKey || !sameRoot;
    if (!copy && d.paths.every((p) => dirname(p) === dest.path)) return null; // already there
    return copy ? 'copy' : 'move';
  }
  return hasOsFiles(ev.dataTransfer) ? 'import' : null;
}

function mark(ev: DragEvent, on: boolean): void {
  const el = ev.currentTarget as HTMLElement;
  if (on) el.dataset.dropTarget = 'true';
  else delete el.dataset.dropTarget;
}

function dropProps(dest: Loc): Record<string, unknown> {
  return {
    onDragOver: (ev: DragEvent) => {
      const mode = dropMode(ev, dest);
      if (!mode) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = mode === 'move' ? 'move' : 'copy';
      mark(ev, true);
    },
    onDragLeave: (ev: DragEvent) => mark(ev, false),
    onDrop: (ev: DragEvent) => {
      mark(ev, false);
      const mode = dropMode(ev, dest);
      if (!mode || !ev.dataTransfer) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (mode === 'import') {
        // Read the items now: they expire when the event ends.
        const pending = readDropped(ev.dataTransfer);
        void pending
          .then((items) => importDropped(provider, items, dest, askConflict))
          .then(() => refresh());
        return;
      }
      let d = dragging;
      if (!d) {
        try {
          d = JSON.parse(ev.dataTransfer.getData(MIME)) as Drag;
        } catch {
          return;
        }
      }
      dragging = null;
      const items = d.paths.map((path) => ({ rootId: d.rootId, path }));
      void transferItems(provider, mode, items, dest, askConflict).then(() => refresh());
    },
  };
}

setCrumbProps((loc) => dropProps(loc));

setRowExtras({
  onKeyDown: listKeys,
  rowProps(e, i) {
    const c = current.value;
    if (!c) return {};
    const loc = { rootId: c.rootId, path: e.path };
    return {
      'data-cut': isCut(loc) ? 'true' : undefined,
      draggable: renaming.value?.path !== e.path,
      onDragStart: (ev: DragEvent) => {
        if (!selected.value.has(e.path)) clickRow(i, { ctrl: false, shift: false });
        const d: Drag = { rootId: c.rootId, paths: selectedEntries.value.map((x) => x.path) };
        dragging = d;
        ev.dataTransfer?.setData(MIME, JSON.stringify(d));
        ev.dataTransfer?.setData('text/plain', d.paths.join('\n'));
        if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'copyMove';
      },
      onDragEnd: () => {
        dragging = null;
      },
      ...(e.kind === 'directory' ? dropProps(loc) : {}),
    };
  },
  listProps() {
    const c = current.value;
    return {
      ...(c ? dropProps(c) : {}),
      'data-testid': 'rows',
      onContextMenu: (ev: MouseEvent) => {
        if ((ev.target as Element).closest('[role="row"]')) return;
        ev.preventDefault();
        selected.value = new Set();
        openEntryMenu(ev.clientX, ev.clientY, []);
      },
    };
  },
});

// ---------- context menu ----------

addMenuItems((t) => {
  const c = current.value;
  if (!c) return [];
  if (t.length === 0) {
    return [
      {
        label: 'Paste',
        shortcut: 'Ctrl+V',
        disabled: !clipboard.value,
        action: () => void paste(),
      },
      { label: 'New folder', shortcut: 'Alt+N', action: () => void newFolder() },
      { label: 'New text file', shortcut: 'Ctrl+Alt+N', action: () => void newTextFile() },
    ];
  }
  const one = t.length === 1 ? t[0] : undefined;
  return [
    {
      label: 'Cut',
      shortcut: 'Ctrl+X',
      separatorBefore: true,
      action: () => copySelection('cut', t),
    },
    { label: 'Copy', shortcut: 'Ctrl+C', action: () => copySelection('copy', t) },
    ...(one?.kind === 'directory' && clipboard.value
      ? [
          {
            label: 'Paste into folder',
            action: () => void paste({ rootId: c.rootId, path: one.path }),
          },
        ]
      : []),
    { label: 'Duplicate', shortcut: 'Ctrl+D', action: () => void duplicate(t) },
    ...(one
      ? [
          { label: 'Rename', shortcut: 'F2', action: () => renameEntry(one) },
          { label: 'Copy relative path', action: () => void copyPath(one.path) },
        ]
      : []),
    {
      label: 'Delete',
      shortcut: 'Delete',
      separatorBefore: true,
      action: () => void deleteItems(t),
    },
    {
      label: 'Delete permanently…',
      shortcut: 'Shift+Delete',
      action: () => void deletePermanently(t),
    },
  ];
});

// ---------- progress in the status bar ----------

setStatusOpsSlot(() => {
  const list = ops.value;
  const o = list[0];
  if (!o) return null;
  const pr = o.progress;
  let detail = '';
  if (pr?.itemsTotal && pr.itemsTotal > 1) detail += ` · ${pr.itemsDone}/${pr.itemsTotal}`;
  if (pr?.bytesTotal) detail += ` · ${Math.round((100 * pr.bytesDone) / pr.bytesTotal)}%`;
  else if (pr?.bytesDone) detail += ` · ${formatSize(pr.bytesDone)}`;
  return (
    <span class="op-status" data-testid="op-status" role="status">
      {o.label}…{detail}
      {list.length > 1 && ` (+${list.length - 1} queued)`}{' '}
      <button class="link-btn" data-testid="op-cancel" onClick={() => o.cancel()}>
        Cancel
      </button>
    </span>
  );
});

// ---------- lightbox (M-9 Delete, F2) ----------

async function lightboxDelete(item: Entry): Promise<void> {
  const s = lightbox.value;
  if (!s) return;
  const at = s.items.findIndex((x) => x.path === item.path);
  const label = `“${item.name}”`;
  const b = await enqueue(
    `Move ${label} to the trash`,
    ({ signal }) => trashItems(provider, s.rootId, [item.path], signal),
    (batch) => ({
      message: `Moved ${label} to the trash.`,
      action: { label: 'Undo', run: () => undo(batch) },
    }),
  );
  if (!b) return;
  const cur = lightbox.value;
  if (cur) {
    const items = cur.items.filter((x) => x.path !== item.path);
    if (items.length === 0) {
      lightbox.value = null;
      setTimeout(focusList, 0);
    } else lightbox.value = { ...cur, items, index: Math.min(at, items.length - 1) };
  }
  await refresh();
}

async function lightboxRename(item: Entry): Promise<void> {
  const s = lightbox.value;
  if (!s) return;
  const r = await ask({
    title: 'Rename',
    input: {
      label: 'Name',
      value: item.name,
      select: splitExt(item.name)[0].length,
      validate: (v) => (v === item.name ? null : renameError(item, v)),
    },
    buttons: [
      { id: 'ok', label: 'Rename', primary: true },
      { id: 'cancel', label: 'Cancel' },
    ],
    cancelId: 'cancel',
    testId: 'rename-dialog',
  });
  const name = r.value;
  if (r.id !== 'ok' || !name || name === item.name) return;
  try {
    await provider.rename(s.rootId, item.path, name);
  } catch (e) {
    showToast({ kind: 'error', message: `Rename failed: ${errorMessage(e)}` });
    return;
  }
  const renamed = { ...item, name, path: join(dirname(item.path), name) };
  const cur = lightbox.value;
  if (cur)
    lightbox.value = { ...cur, items: cur.items.map((x) => (x.path === item.path ? renamed : x)) };
  await refresh();
}

lightboxExtras.onKey = (e, item) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.key === 'Delete' && !e.shiftKey) {
    void lightboxDelete(item);
    return true;
  }
  if (e.key === 'F2' && !e.shiftKey) {
    void lightboxRename(item);
    return true;
  }
  return false;
};
