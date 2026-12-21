// Lazy CodeMirror editor (spec §3: loaded only when editing).
import { useEffect, useRef, useState } from 'preact/hooks';
import type { EditorInstance, EditorOpts } from './codemirror';

/**
 * `doc` is read at creation and whenever `docVersion` changes (a reload from disk). In between, the
 * editor owns the text and reports it through onChange, so a stale render can never revert typing.
 */
export function Editor(props: EditorOpts & { autoFocus?: boolean; docVersion: number }) {
  const host = useRef<HTMLDivElement>(null);
  const inst = useRef<EditorInstance | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    void import('./codemirror').then(({ createEditor }) => {
      if (!live || !host.current) return;
      inst.current = createEditor(host.current, {
        doc: latest.current.doc,
        language: latest.current.language,
        readOnly: latest.current.readOnly,
        onChange: (d) => latest.current.onChange(d),
        onScrollLine: (l) => latest.current.onScrollLine?.(l),
      });
      setReady(true);
      if (latest.current.autoFocus) inst.current.focus();
    });
    return () => {
      live = false;
      inst.current?.destroy();
      inst.current = null;
    };
  }, [props.language, props.readOnly]);

  // External replacement of the document (reload from disk).
  const seenVersion = useRef(props.docVersion);
  useEffect(() => {
    if (seenVersion.current === props.docVersion) return;
    seenVersion.current = props.docVersion;
    const i = inst.current;
    if (i && i.getValue() !== props.doc) i.setValue(props.doc);
  }, [props.docVersion]);

  return (
    <div class="editor" ref={host} data-testid="editor" data-ready={ready ? 'true' : 'false'}>
      {!ready && <div class="viewer-message">Loading editor…</div>}
    </div>
  );
}
