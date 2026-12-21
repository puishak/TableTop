// File list (spec §4, B-4…B-9, B-12): sortable columns, custom virtual windowing, ARIA grid.
// Focus stays on the grid element; the focused row is exposed through aria-activedescendant.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { visible, loading, listError, current, entries } from '../state/location';
import { sort, toggleSort } from '../state/settings';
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

export const ROW_HEIGHT = 28;
const OVERSCAN = 8;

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
}
let extras: RowExtras = {};
export function setRowExtras(x: RowExtras): void {
  extras = x;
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
  const list = visible.value;
  const sel = selected.value;
  const focus = focusIndex.value;

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    setHeight(el.clientHeight);
    return () => ro.disconnect();
  }, []);

  // Back to the top for a new folder.
  const loc = current.value;
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
    setScrollTop(0);
  }, [loc?.rootId, loc?.path]);

  // Keep the focused row in view.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const top = focus * ROW_HEIGHT;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + ROW_HEIGHT > el.scrollTop + el.clientHeight)
      el.scrollTop = top + ROW_HEIGHT - el.clientHeight;
  }, [focus]);

  const first = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const last = Math.min(list.length, Math.ceil((scrollTop + height) / ROW_HEIGHT) + OVERSCAN);
  const pageRows = Math.max(1, Math.floor(height / ROW_HEIGHT) - 1);

  const onKeyDown = (ev: KeyboardEvent) => {
    if ((ev.target as HTMLElement).tagName === 'INPUT') return;
    if (extras.onKeyDown?.(ev)) return;
    const mods = { ctrl: ev.ctrlKey || ev.metaKey, shift: ev.shiftKey };
    const n = list.length;
    let handled = true;
    switch (ev.key) {
      case 'ArrowDown':
        if (ev.altKey) return;
        moveFocus(focus + 1, mods);
        break;
      case 'ArrowUp':
        if (ev.altKey) return;
        moveFocus(focus - 1, mods);
        break;
      case 'Home':
        moveFocus(0, mods);
        break;
      case 'End':
        moveFocus(n - 1, mods);
        break;
      case 'PageDown':
        moveFocus(focus + pageRows, mods);
        break;
      case 'PageUp':
        moveFocus(focus - pageRows, mods);
        break;
      case ' ':
        toggleFocused();
        break;
      case 'Enter': {
        const e = list[focus];
        const c = current.value;
        if (!e || !c) break;
        if (ev.ctrlKey || ev.metaKey) void openInNewTab({ rootId: c.rootId, path: e.path }, e.kind);
        else if (ev.shiftKey) void openInNewWindow({ rootId: c.rootId, path: e.path }, e.kind);
        else if (ev.altKey)
          return; // Alt+Enter: properties (M6)
        else openEntry(e);
        break;
      }
      case 'ContextMenu':
      case 'F10': {
        if (ev.key === 'F10' && !ev.shiftKey) return;
        const e = list[focus];
        if (!e) break;
        if (!selected.value.has(e.path)) moveFocus(focus, { ctrl: false, shift: false });
        const r = document.getElementById(`row-${focus}`)?.getBoundingClientRect();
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
    if (!handled && ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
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

  const s = sort.value;
  const err = listError.value;
  const renamingPath = renaming.value?.path;
  return (
    <div class="filelist-wrap">
      <div
        class="filelist"
        role="grid"
        aria-label="Files"
        aria-rowcount={list.length + 1}
        aria-colcount={4}
        aria-multiselectable="true"
        aria-busy={loading.value}
        tabIndex={0}
        data-testid="file-list"
        aria-activedescendant={list[focus] ? `row-${focus}` : undefined}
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
          <div class="spacer" style={{ height: `${list.length * ROW_HEIGHT}px` }}>
            {list.slice(first, last).map((e, k) => {
              const i = first + k;
              const isSel = sel.has(e.path);
              return (
                <div
                  key={e.path}
                  id={`row-${i}`}
                  role="row"
                  aria-rowindex={i + 2}
                  aria-selected={isSel}
                  class={`row ${isSel ? 'selected' : ''} ${i === focus ? 'focused' : ''}`}
                  style={{ transform: `translateY(${i * ROW_HEIGHT}px)` }}
                  data-path={e.path}
                  data-kind={e.kind}
                  onMouseDown={(ev) => {
                    if (ev.button === 1) ev.preventDefault(); // no autoscroll on middle-click
                    if (ev.button !== 0) return;
                    const plain = !ev.ctrlKey && !ev.metaKey && !ev.shiftKey;
                    const wasOnlySelected = sel.size === 1 && isSel && i === focus;
                    clearTimeout(slowClick);
                    if (plain && wasOnlySelected && (ev.target as Element).closest('.name')) {
                      slowClick = setTimeout(() => void startRename(e.path), SLOW_CLICK_MS);
                    }
                    clickRow(i, { ctrl: ev.ctrlKey || ev.metaKey, shift: ev.shiftKey });
                  }}
                  onDblClick={() => {
                    clearTimeout(slowClick);
                    openEntry(e);
                  }}
                  onAuxClick={(ev) => {
                    const c = current.value;
                    if (ev.button !== 1 || !c) return;
                    ev.preventDefault();
                    void openInNewTab({ rootId: c.rootId, path: e.path }, e.kind);
                  }}
                  onContextMenu={(ev) => {
                    ev.preventDefault();
                    if (!sel.has(e.path)) clickRow(i, { ctrl: false, shift: false });
                    openEntryMenu(ev.clientX, ev.clientY, selectedEntries.value);
                  }}
                  {...(extras.rowProps?.(e, i) ?? {})}
                >
                  <div role="gridcell" class="col-name">
                    <span class="icon" aria-hidden="true">
                      {entryIcon(e)}
                    </span>
                    {renamingPath === e.path ? (
                      <RenameInput entry={e} />
                    ) : (
                      <span class="name">{e.name}</span>
                    )}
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
                </div>
              );
            })}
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
