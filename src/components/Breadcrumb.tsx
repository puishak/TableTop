// Clickable breadcrumb (B-8), also editable as a relative path (spec §4).
import { Fragment } from 'preact';
import { useState, useRef, useEffect } from 'preact/hooks';
import { current } from '../state/location';
import { navigate } from '../state/history';
import { rootById } from '../state/roots';
import { normalize, segments } from '../lib/paths';
import { provider } from '../app/services';
import { focusList } from '../app/actions';
import type { Loc } from '../providers/types';

export function Breadcrumb() {
  const cur = current.value;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  if (!cur) return <div class="breadcrumb" />;
  const rootName = rootById(cur.rootId)?.info.name ?? 'Root';
  const segs = segments(cur.path);

  const startEdit = () => {
    setText(cur.path);
    setError(null);
    setEditing(true);
  };

  const commit = async () => {
    const path = normalize(text);
    try {
      const e = await provider.stat(cur.rootId, path);
      if (e.kind !== 'directory') throw new Error('not a folder');
      setEditing(false);
      await navigate({ rootId: cur.rootId, path });
      focusList();
    } catch {
      setError(`No folder "${path}" in ${rootName}`);
    }
  };

  if (editing) {
    return (
      <div class="breadcrumb editing">
        <input
          ref={input}
          class="path-input"
          aria-label="Folder path"
          data-testid="path-input"
          value={text}
          onInput={(e) => setText((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void commit();
            if (e.key === 'Escape') {
              e.stopPropagation();
              setEditing(false);
              focusList();
            }
          }}
          onBlur={() => setEditing(false)}
        />
        {error && (
          <span class="error" role="alert">
            {error}
          </span>
        )}
      </div>
    );
  }

  return (
    <nav class="breadcrumb" aria-label="Breadcrumb" data-testid="breadcrumb" onDblClick={startEdit}>
      <button
        class="crumb"
        onClick={() => void navigate({ rootId: cur.rootId, path: '' })}
        {...crumbProps({ rootId: cur.rootId, path: '' })}
      >
        {rootName}
      </button>
      {segs.map((s, i) => (
        <Fragment key={i}>
          <span class="crumb-sep" aria-hidden="true">
            ›
          </span>
          <button
            class="crumb"
            aria-current={i === segs.length - 1 ? 'location' : undefined}
            onClick={() =>
              void navigate({ rootId: cur.rootId, path: segs.slice(0, i + 1).join('/') })
            }
            {...crumbProps({ rootId: cur.rootId, path: segs.slice(0, i + 1).join('/') })}
          >
            {s}
          </button>
        </Fragment>
      ))}
      <button
        class="icon-btn crumb-edit"
        aria-label="Edit path"
        title="Edit path (Ctrl+L)"
        onClick={startEdit}
      >
        ✎
      </button>
    </nav>
  );
}

/** Extra props per crumb (F-5: crumbs are drop targets). */
let crumbProps: (loc: Loc) => Record<string, unknown> = () => ({});
export function setCrumbProps(fn: (loc: Loc) => Record<string, unknown>): void {
  crumbProps = fn;
}

/** Ctrl+L: switch the breadcrumb to its path input. */
export function editBreadcrumb(): void {
  document.querySelector<HTMLButtonElement>('.crumb-edit')?.click();
}
