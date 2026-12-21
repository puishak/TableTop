// File list (spec §4, B-4…B-9, B-12): sortable columns, custom virtual windowing, ARIA grid.
// Focus stays on the grid element; the focused row is exposed through aria-activedescendant.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { visible, loading, listError, current, entries } from '../state/location';
import { settings, sort, toggleSort } from '../state/settings';
import type { SortKey } from '../state/sorting';
import {
  selected,
  focusIndex,
  clickRow,
  moveFocus,
  toggleFocused,
  selectAll,
} from '../state/selection';
import { formatDate, formatSize, typeLabel } from '../lib/format';
import { entryIcon } from './icons';
import { openEntry } from '../app/actions';
import { openInNewTab, openInNewWindow } from '../app/open';
import { openEntryMenu } from './ContextMenu';
import { selectedEntries } from '../state/selection';
import { focusFilter } from './FilterBox';
import { filter } from '../state/location';
import type { Entry } from '../providers/types';
import { renaming, startRename, endRename } from '../state/rename';
import { commitRename, renameError } from '../app/rename';
import { splitExt } from '../lib/paths';
import { Thumb } from './Thumb';

export const ROW_HEIGHT = 28;
const OVERSCAN = 8;
/** Grid view (B-10): tile box and thumbnail size. */
export const TILE_W = 148;
export const TILE_H = 164;
export const THUMB_PX = 160;

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'size', label: 'Size' },
  { key: 'modified', label: 'Modified' },
  { key: 'type', label: 'Type' },
];

/** Extra per-row behaviour added by later milestones (drag and drop, context menu, cut state). */
export interface RowExtras {
  rowProps?(e: Entry, index: number): Record<string, unknown>;
  /** Props for the rows area (drop target for the current folder, background context menu). */
  listProps?(): Record<string, unknown>;
  onKeyDown?(ev: KeyboardEvent): boolean;
  /** Alt+Enter on an item (B-14 Properties). */
  onAltEnter?(e: Entry): void;
}
let extras: RowExtras = {};
/** Merges into the current extras (file operations, properties…). */
export function setRowExtras(x: RowExtras): void {
  extras = { ...extras, ...x };
}

/** F-3 slow double-click: a second click on the name of the selected item, without a double-click. */
let slowClick: ReturnType<typeof setTimeout> | undefined;
const SLOW_CLICK_MS = 600;

function RenameInput({ entry }: { entry: Entry }) {
  const [value, setValue] = useState(entry.name);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    // The extension is not preselected for files.
    const end = entry.kind === 'file' ? splitExt(entry.name)[0].length : entry.name.length;
    el.setSelectionRange(0, end || entry.name.length);
  }, []);
  // Set once the rename is over, so the blur that follows (focus going back to the list) is ignored.
  const over = useRef(false);
  const finish = (path: string) => {
    over.current = true;
    document.querySelector<HTMLElement>('[data-testid="file-list"]')?.focus();
    endRename(path);
  };
  const commit = async (fromBlur: boolean) => {
    if (busy.current || over.current) return;
    if (value === entry.name) return finish(entry.path);
    const err = renameError(entry, value);
    if (err) {
      if (fromBlur) return finish(entry.path); // leaving with an invalid name cancels
      setError(err);
      return;
    }
    busy.current = true;
    try {
      const next = await commitRename(entry.path, value);
      busy.current = false;
      finish(next);
    } catch (e) {
      busy.current = false;
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <span class="rename">
      <input
        ref={ref}
        class="rename-input"
        data-testid="rename-input"
        aria-label={`New name for ${entry.name}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'rename-error' : undefined}
        value={value}
        spellcheck={false}
        onInput={(e) => {
          setValue((e.target as HTMLInputElement).value);
          setError(null);
        }}
        onMouseDown={(e) => e.stopPropagation()}
        onDblClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault();
            void commit(false);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            finish(entry.path);
          }
        }}
        onBlur={() => void commit(true)}
      />
      {error && (
        <span id="rename-error" class="rename-error" role="alert" data-testid="rename-error">
          {error}
        </span>
      )}
    </span>
  );
}

export function FileList() {
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(600);
  const [width, setWidth] = useState(800);
  const list = visible.value;
  const sel = selected.value;
  const focus = focusIndex.value;
  const grid = settings.value.view === 'grid';

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => {
      setHeight(el.clientHeight);
      setWidth(el.clientWidth);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);

  // One "line" is a row in the list, or a row of tiles in the grid.
  const cols = grid ? Math.max(1, Math.floor(width / TILE_W)) : 1;
  const unit = grid ? TILE_H : ROW_HEIGHT;
  const lines = Math.ceil(list.length / cols);
  const idPrefix = grid ? 'tile' : 'row';

  // Back to the top for a new folder.
  const loc = current.value;
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
    setScrollTop(0);
  }, [loc?.rootId, loc?.path]);

  // Keep the focused item in view.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const top = Math.floor(focus / cols) * unit;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + unit > el.scrollTop + el.clientHeight)
      el.scrollTop = top + unit - el.clientHeight;
  }, [focus, cols, unit]);

  const overscan = grid ? 2 : OVERSCAN;
  const firstLine = Math.max(0, Math.floor(scrollTop / unit) - overscan);
  const lastLine = Math.min(lines, Math.ceil((scrollTop + height) / unit) + overscan);
  const pageItems = Math.max(1, Math.floor(height / unit) - 1) * cols;

  const onKeyDown = (ev: KeyboardEvent) => {
    if ((ev.target as HTMLElement).tagName === 'INPUT') return;
    if (extras.onKeyDown?.(ev)) return;
    const mods = { ctrl: ev.ctrlKey || ev.metaKey, shift: ev.shiftKey };
    const n = list.length;
    let handled = true;
    switch (ev.key) {
      case 'ArrowDown':
        if (ev.altKey) return;
        moveFocus(Math.min(n - 1, focus + cols), mods);
        break;
      case 'ArrowUp':
        if (ev.altKey) return;
        moveFocus(Math.max(0, focus - cols), mods);
        break;
      case 'ArrowRight':
        if (!grid || ev.altKey) return;
        moveFocus(focus + 1, mods);
        break;
      case 'ArrowLeft':
        if (!grid || ev.altKey) return;
        moveFocus(focus - 1, mods);
        break;
      case 'Home':
        moveFocus(0, mods);
        break;
      case 'End':
        moveFocus(n - 1, mods);
        break;
      case 'PageDown':
        moveFocus(focus + pageItems, mods);
        break;
      case 'PageUp':
        moveFocus(focus - pageItems, mods);
        break;
      case ' ':
        toggleFocused();
        break;
      case 'Enter': {
        const e = list[focus];
        const c = current.value;
        if (!e || !c) break;
        if (ev.altKey) {
          if (extras.onAltEnter) extras.onAltEnter(e);
          else return;
        } else if (ev.ctrlKey || ev.metaKey)
          void openInNewTab({ rootId: c.rootId, path: e.path }, e.kind);
        else if (ev.shiftKey) void openInNewWindow({ rootId: c.rootId, path: e.path }, e.kind);
        else openEntry(e);
        break;
      }
      case 'ContextMenu':
      case 'F10': {
        if (ev.key === 'F10' && !ev.shiftKey) return;
        const e = list[focus];
        if (!e) break;
        if (!selected.value.has(e.path)) moveFocus(focus, { ctrl: false, shift: false });
        const r = document.getElementById(`${idPrefix}-${focus}`)?.getBoundingClientRect();
        openEntryMenu(r ? r.left + 40 : 100, r ? r.bottom : 100, selectedEntries.value);
        break;
      }
      case 'a':
      case 'A':
        if (mods.ctrl && !ev.altKey) selectAll();
        else handled = false;
        break;
      default:
        handled = false;
    }
    if (
      !handled &&
      ev.key.length === 1 &&
      ev.key !== '?' && // the help overlay (and not a valid file-name character on Windows)
      !ev.ctrlKey &&
      !ev.metaKey &&
      !ev.altKey
    ) {
      // B-6: typing filters. Send the key to the filter box.
      filter.value += ev.key;
      focusFilter();
      handled = true;
    }
    if (handled) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  };

  /** Mouse behaviour shared by list rows and grid tiles. */
  const itemProps = (e: Entry, i: number, isSel: boolean) => ({
    'aria-selected': isSel,
    'data-path': e.path,
    'data-kind': e.kind,
    onMouseDown: (ev: MouseEvent) => {
      if (ev.button === 1) ev.preventDefault(); // no autoscroll on middle-click
      if (ev.button !== 0) return;
      const plain = !ev.ctrlKey && !ev.metaKey && !ev.shiftKey;
      const wasOnlySelected = sel.size === 1 && isSel && i === focus;
      clearTimeout(slowClick);
      if (plain && wasOnlySelected && (ev.target as Element).closest('.name')) {
        slowClick = setTimeout(() => void startRename(e.path), SLOW_CLICK_MS);
      }
      clickRow(i, { ctrl: ev.ctrlKey || ev.metaKey, shift: ev.shiftKey });
    },
    onDblClick: () => {
      clearTimeout(slowClick);
      openEntry(e);
    },
    onAuxClick: (ev: MouseEvent) => {
      const c = current.value;
      if (ev.button !== 1 || !c) return;
      ev.preventDefault();
      void openInNewTab({ rootId: c.rootId, path: e.path }, e.kind);
    },
    onContextMenu: (ev: MouseEvent) => {
      ev.preventDefault();
      if (!sel.has(e.path)) clickRow(i, { ctrl: false, shift: false });
      openEntryMenu(ev.clientX, ev.clientY, selectedEntries.value);
    },
    ...(extras.rowProps?.(e, i) ?? {}),
  });

  const nameOf = (e: Entry) =>
    renamingPath === e.path ? <RenameInput entry={e} /> : <span class="name">{e.name}</span>;

  const s = sort.value;
  const err = listError.value;
  const renamingPath = renaming.value?.path;
  const rootId = loc?.rootId ?? '';

  const rendered: preact.ComponentChildren[] = [];
  if (grid) {
    for (let line = firstLine; line < lastLine; line++) {
      const tiles = list.slice(line * cols, line * cols + cols);
      rendered.push(
        <div
          key={`line-${line}`}
          role="row"
          aria-rowindex={line + 2}
          class="grid-line"
          style={{ transform: `translateY(${line * TILE_H}px)`, height: `${TILE_H}px` }}
        >
          {tiles.map((e, k) => {
            const i = line * cols + k;
            const isSel = sel.has(e.path);
            return (
              <div
                key={e.path}
                id={`tile-${i}`}
                role="gridcell"
                class={`tile ${isSel ? 'selected' : ''} ${i === focus ? 'focused' : ''}`}
                style={{ width: `${TILE_W}px` }}
                title={e.name}
                {...itemProps(e, i, isSel)}
              >
                <div class="tile-thumb">
                  <Thumb rootId={rootId} entry={e} px={THUMB_PX} />
                </div>
                {nameOf(e)}
              </div>
            );
          })}
        </div>,
      );
    }
  } else {
    for (let i = firstLine; i < lastLine; i++) {
      const e = list[i]!;
      const isSel = sel.has(e.path);
      rendered.push(
        <div
          key={e.path}
          id={`row-${i}`}
          role="row"
          aria-rowindex={i + 2}
          class={`row ${isSel ? 'selected' : ''} ${i === focus ? 'focused' : ''}`}
          style={{ transform: `translateY(${i * ROW_HEIGHT}px)` }}
          {...itemProps(e, i, isSel)}
        >
          <div role="gridcell" class="col-name">
            <span class="icon" aria-hidden="true">
              {entryIcon(e)}
            </span>
            {nameOf(e)}
          </div>
          <div role="gridcell" class="col-size">
            {e.kind === 'file' ? formatSize(e.size) : ''}
          </div>
          <div role="gridcell" class="col-modified">
            {formatDate(e.lastModified)}
          </div>
          <div role="gridcell" class="col-type">
            {typeLabel(e.name, e.kind)}
          </div>
        </div>,
      );
    }
  }

  return (
    <div class={`filelist-wrap ${grid ? 'is-grid' : ''}`}>
      <div
        class="filelist"
        role="grid"
        aria-label="Files"
        aria-rowcount={lines + 1}
        aria-colcount={grid ? cols : 4}
        aria-multiselectable="true"
        aria-busy={loading.value}
        tabIndex={0}
        data-testid="file-list"
        data-view={grid ? 'grid' : 'list'}
        aria-activedescendant={list[focus] ? `${idPrefix}-${focus}` : undefined}
        onKeyDown={onKeyDown}
      >
        <div class="row header" role="row" aria-rowindex={1}>
          {COLUMNS.map((c) => (
            <div
              key={c.key}
              role="columnheader"
              class={`col-${c.key}`}
              aria-sort={s.key === c.key ? (s.dir === 1 ? 'ascending' : 'descending') : 'none'}
            >
              <button
                class="col-btn"
                tabIndex={-1}
                onClick={() => toggleSort(c.key)}
                data-testid={`sort-${c.key}`}
              >
                {c.label}
                {s.key === c.key && <span aria-hidden="true">{s.dir === 1 ? ' ▲' : ' ▼'}</span>}
              </button>
            </div>
          ))}
        </div>
        <div
          class="rows"
          ref={scroller}
          role="rowgroup"
          onScroll={(e) => setScrollTop((e.target as HTMLDivElement).scrollTop)}
          {...(extras.listProps?.() ?? {})}
        >
          <div class="spacer" style={{ height: `${lines * unit}px` }}>
            {rendered}
          </div>
          {list.length === 0 && !loading.value && !err && (
            <p class="empty" data-testid="empty-folder">
              {entries.value.length > 0 ? 'No items match the filter.' : 'This folder is empty.'}
            </p>
          )}
          {err && (
            <p class="error" role="alert" data-testid="list-error">
              {err}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
