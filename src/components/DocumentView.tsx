// Markdown and text documents (spec §8): Read / Edit / Split modes (MD-2), Ctrl+S save with a dirty
// indicator and Save/Discard/Cancel on leave (MD-6), the on-disk change check (MD-7) and split-mode
// scroll sync (MD-8). Plain text uses the same editor without preview.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Loc } from '../providers/types';
import type { Loaded } from './viewers/FileViewer';
import { provider } from '../app/services';
import { loadText, type TextLoad } from '../media/textLimits';
import { languageOf } from '../media/types';
import { settings, updateSettings } from '../state/settings';
import { Editor } from './Editor/Editor';
import { MarkdownView } from './MarkdownView/MarkdownView';
import { HighlightedText, TextNotices } from './viewers/TextView';
import { ask } from './Dialog';
import { addLeaveGuard, docDirty, nextDocMode } from './viewers/nav';
import type { Rendered } from '../markdown/md';

type Mode = 'read' | 'edit' | 'split';
const PREVIEW_DEBOUNCE_MS = 120;

export function DocumentView({
  loaded,
  loc,
  reload,
  kind,
}: {
  loaded: Loaded;
  loc: Loc;
  reload: () => void;
  kind: 'markdown' | 'text';
}) {
  const [t, setT] = useState<TextLoad | null>(null);
  const [text, setText] = useState('');
  const [docVersion, setDocVersion] = useState(0);
  const saved = useRef('');
  const baseModified = useRef(loaded.entry.lastModified);
  const [mode, setModeState] = useState<Mode>(() => {
    const forced = nextDocMode.value;
    nextDocMode.value = null;
    if (forced) return forced;
    return kind === 'markdown' ? settings.value.mdMode : 'read';
  });
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const preview = useRef<HTMLDivElement>(null);
  const dirty = t !== null && text !== saved.current;
  const readOnly = t?.readOnly ?? true;

  // Load the file's text.
  useEffect(() => {
    let live = true;
    void loadText(loaded.file).then((r) => {
      if (!live) return;
      saved.current = r.text;
      baseModified.current = loaded.entry.lastModified;
      setT(r);
      setText(r.text);
      setDocVersion((v) => v + 1);
      if (r.readOnly) setModeState('read');
    });
    return () => {
      live = false;
    };
  }, [loaded]);

  useEffect(() => {
    docDirty.value = dirty;
  }, [dirty]);
  useEffect(() => () => void (docDirty.value = false), []);

  // Render Markdown (debounced while typing in split mode).
  useEffect(() => {
    if (kind !== 'markdown' || t === null || mode === 'edit') return;
    let live = true;
    const run = () =>
      void import('../markdown/md').then(({ renderMarkdown }) =>
        renderMarkdown(text).then((r) => live && setRendered(r)),
      );
    if (rendered === null) {
      run();
      return () => void (live = false);
    }
    const timer = setTimeout(run, PREVIEW_DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [text, mode, kind, t]);

  const setMode = (m: Mode) => {
    if (readOnly && m !== 'read') {
      setStatus('This file opens read-only.');
      return;
    }
    setModeState(m);
    if (kind === 'markdown') updateSettings({ mdMode: m });
  };
  const cycle = () => {
    const order: Mode[] = kind === 'markdown' ? ['read', 'edit', 'split'] : ['read', 'edit'];
    setMode(order[(order.indexOf(mode) + 1) % order.length]!);
  };

  const save = async (): Promise<boolean> => {
    if (readOnly) return false;
    try {
      const now = await provider.stat(loc.rootId, loc.path);
      if (now.lastModified !== baseModified.current) {
        const r = await ask({
          title: 'Changed on disk',
          message: `“${loaded.entry.name}” was changed by another program since you opened it.`,
          buttons: [
            { id: 'overwrite', label: 'Overwrite', danger: true },
            { id: 'reload', label: 'Reload' },
            { id: 'cancel', label: 'Cancel', primary: true },
          ],
          cancelId: 'cancel',
          testId: 'external-change-dialog',
        });
        if (r.id === 'cancel') return false;
        if (r.id === 'reload') {
          saved.current = text; // discard silently: the user chose the disk version
          reload();
          return false;
        }
      }
      const content = text;
      await provider.writeFile(loc.rootId, loc.path, content, { overwrite: true });
      baseModified.current = (await provider.stat(loc.rootId, loc.path)).lastModified;
      saved.current = content;
      setStatus('Saved');
      setText((x) => x); // re-render the dirty state
      setT((x) => (x ? { ...x } : x));
      return true;
    } catch (e) {
      setStatus(`Could not save: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  };

  // Keep the latest callbacks for listeners registered once.
  const api = useRef({ save, cycle, dirty });
  api.current = { save, cycle, dirty };

  // Ctrl+S, Ctrl+E.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if ((e.target as Element | null)?.closest?.('[role="alertdialog"]')) return;
      if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        void api.current.save();
      } else if (e.key === 'e' || e.key === 'E') {
        e.preventDefault();
        api.current.cycle();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);

  // MD-6: Save / Discard / Cancel when leaving with unsaved changes, plus beforeunload.
  useEffect(() => {
    const off = addLeaveGuard(async () => {
      if (!api.current.dirty) return true;
      const r = await ask({
        title: 'Unsaved changes',
        message: `Save changes to “${loaded.entry.name}”?`,
        buttons: [
          { id: 'save', label: 'Save', primary: true },
          { id: 'discard', label: 'Discard' },
          { id: 'cancel', label: 'Cancel' },
        ],
        cancelId: 'cancel',
        testId: 'unsaved-dialog',
      });
      if (r.id === 'save') return api.current.save();
      return r.id === 'discard';
    });
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!api.current.dirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      off();
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [loc.rootId, loc.path]);

  // MD-8: block-level scroll sync, editor → preview.
  const syncPreview = (line: number) => {
    if (mode !== 'split') return;
    const pv = preview.current;
    if (!pv) return;
    let best: HTMLElement | null = null;
    for (const el of pv.querySelectorAll<HTMLElement>('[data-line]')) {
      if (Number(el.dataset.line) <= line) best = el;
      else break;
    }
    pv.scrollTop = best ? best.offsetTop : 0; // .md-scroll is the offsetParent
  };

  if (!t) return <div class="viewer-message">Loading…</div>;

  const modes: Mode[] = kind === 'markdown' ? ['read', 'edit', 'split'] : ['read', 'edit'];
  const editor = (
    <Editor
      doc={text}
      docVersion={docVersion}
      language={kind}
      readOnly={readOnly}
      autoFocus
      onChange={(d) => {
        setText(d);
        setStatus(null);
      }}
      onScrollLine={syncPreview}
    />
  );
  const view =
    kind === 'markdown' ? (
      rendered ? (
        <MarkdownView
          html={rendered.html}
          meta={rendered.meta}
          outline={rendered.outline}
          showOutline={mode === 'read' && settings.value.mdOutline}
          rootId={loc.rootId}
          mdPath={loc.path}
          scrollRef={preview}
        />
      ) : (
        <div class="viewer-message">Rendering…</div>
      )
    ) : (
      <HighlightedText text={text} language={languageOf(loaded.entry.name)} />
    );

  return (
    <div
      class={`doc doc-${mode}`}
      data-testid="document-view"
      data-mode={mode}
      data-dirty={dirty ? 'true' : 'false'}
    >
      <div class="doc-toolbar" role="toolbar" aria-label="Document">
        <div class="segmented" role="group" aria-label="Mode">
          {modes.map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              disabled={readOnly && m !== 'read'}
              onClick={() => setMode(m)}
              data-testid={`mode-${m}`}
              title={`${m[0]!.toUpperCase()}${m.slice(1)} (Ctrl+E cycles)`}
            >
              {m[0]!.toUpperCase() + m.slice(1)}
            </button>
          ))}
        </div>
        {kind === 'markdown' && mode === 'read' && (
          <button
            aria-pressed={settings.value.mdOutline}
            onClick={() => updateSettings({ mdOutline: !settings.value.mdOutline })}
            data-testid="toggle-outline"
          >
            Outline
          </button>
        )}
        <button
          disabled={!dirty || readOnly}
          onClick={() => void save()}
          data-testid="save"
          title="Save (Ctrl+S)"
        >
          Save
        </button>
        {dirty && (
          <span
            class="dirty-dot"
            aria-label="Unsaved changes"
            title="Unsaved changes"
            data-testid="dirty-indicator"
          >
            ●
          </span>
        )}
        {status && (
          <span class="muted" role="status" data-testid="doc-status">
            {status}
          </span>
        )}
      </div>
      <TextNotices t={t} size={loaded.file.size} />
      <div class="doc-body">
        {mode === 'read' && view}
        {mode === 'edit' && editor}
        {mode === 'split' && (
          <>
            <div class="split-pane">{editor}</div>
            <div class="split-pane">{view}</div>
          </>
        )}
      </div>
    </div>
  );
}
