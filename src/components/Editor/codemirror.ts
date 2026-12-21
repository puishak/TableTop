// CodeMirror 6 setup (spec §3), loaded lazily only when editing.
import { EditorView, basicSetup } from 'codemirror';
import { markdown } from '@codemirror/lang-markdown';

export interface EditorOpts {
  doc: string;
  language: 'markdown' | 'text';
  readOnly: boolean;
  onChange(doc: string): void;
  /** Top visible source line (0-based) after a scroll, for split-mode sync (MD-8). */
  onScrollLine?(line: number): void;
}

export interface EditorInstance {
  view: EditorView;
  getValue(): string;
  setValue(s: string): void;
  focus(): void;
  destroy(): void;
}

export function createEditor(parent: HTMLElement, o: EditorOpts): EditorInstance {
  const view = new EditorView({
    parent,
    doc: o.doc,
    extensions: [
      basicSetup,
      EditorView.lineWrapping,
      ...(o.language === 'markdown' ? [markdown()] : []),
      EditorView.editable.of(!o.readOnly),
      EditorView.contentAttributes.of({ 'aria-label': 'Editor', 'data-testid': 'editor-content' }),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) o.onChange(u.state.doc.toString());
      }),
    ],
  });
  const onScroll = () => {
    if (!o.onScrollLine) return;
    const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop);
    o.onScrollLine(view.state.doc.lineAt(block.from).number - 1);
  };
  view.scrollDOM.addEventListener('scroll', onScroll, { passive: true });
  return {
    view,
    getValue: () => view.state.doc.toString(),
    setValue: (s) => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: s } }),
    focus: () => view.focus(),
    destroy: () => {
      view.scrollDOM.removeEventListener('scroll', onScroll);
      view.destroy();
    },
  };
}
