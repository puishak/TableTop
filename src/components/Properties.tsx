// B-14 Properties: name, path, size (a folder's on demand, cancellable), modified, type.
import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Modal } from './Modal';
import { provider } from '../app/services';
import { folderSize, type SizeTotals } from '../ops/folderSize';
import { isFsError } from '../providers/errors';
import { formatDate, formatSize, typeLabel } from '../lib/format';
import { rootById } from '../state/roots';
import type { Entry } from '../providers/types';

export const propertiesOf = signal<{ rootId: string; entry: Entry } | null>(null);

export function showProperties(rootId: string, entry: Entry): void {
  propertiesOf.value = { rootId, entry };
}

function exact(bytes: number): string {
  return `${formatSize(bytes)} (${bytes.toLocaleString()} bytes)`;
}

export function PropertiesHost() {
  const p = propertiesOf.value;
  return p ? (
    <PropertiesDialog key={`${p.rootId}:${p.entry.path}`} rootId={p.rootId} entry={p.entry} />
  ) : null;
}

function PropertiesDialog({ rootId, entry: listed }: { rootId: string; entry: Entry }) {
  // A file picked while its folder is still listing may not have its size and date yet: stat it.
  const [entry, setEntry] = useState(listed);
  useEffect(() => {
    if (listed.kind !== 'file' || listed.lastModified !== undefined) return;
    let live = true;
    provider.stat(rootId, listed.path).then(
      (e) => live && setEntry(e),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [rootId, listed]);
  const [totals, setTotals] = useState<SizeTotals | null>(null);
  const [state, setState] = useState<'idle' | 'running' | 'done' | 'cancelled' | 'error'>('idle');
  const [error, setError] = useState('');
  const ac = useRef<AbortController | null>(null);
  useEffect(() => () => ac.current?.abort(), []);

  const calc = () => {
    ac.current?.abort();
    const c = new AbortController();
    ac.current = c;
    setState('running');
    setTotals({ bytes: 0, files: 0, folders: 0 });
    folderSize(provider, rootId, entry.path, c.signal, setTotals).then(
      (t) => {
        setTotals(t);
        setState('done');
      },
      (e: unknown) => {
        if (isFsError(e, 'Aborted')) setState('cancelled');
        else {
          setError(e instanceof Error ? e.message : String(e));
          setState('error');
        }
      },
    );
  };
  const close = () => {
    ac.current?.abort();
    propertiesOf.value = null;
  };

  const root = rootById(rootId)?.info.name ?? '';
  const dir = entry.kind === 'directory';
  return (
    <Modal title={`Properties: ${entry.name}`} onClose={close} testId="properties">
      <dl class="props">
        <dt>Name</dt>
        <dd data-testid="prop-name">{entry.name}</dd>
        <dt>Location</dt>
        <dd data-testid="prop-path">
          {root} / {entry.path}
        </dd>
        <dt>Type</dt>
        <dd>{typeLabel(entry.name, entry.kind)}</dd>
        <dt>Size</dt>
        <dd data-testid="prop-size">
          {!dir && exact(entry.size ?? 0)}
          {dir && state === 'idle' && (
            <button data-autofocus onClick={calc} data-testid="calc-size">
              Calculate size
            </button>
          )}
          {dir && totals && state !== 'idle' && (
            <span aria-live="polite">
              {exact(totals.bytes)} · {totals.files} {totals.files === 1 ? 'file' : 'files'},{' '}
              {totals.folders} {totals.folders === 1 ? 'folder' : 'folders'}
              {state === 'running' && '…'}
              {state === 'cancelled' && ' (cancelled)'}
            </span>
          )}
          {dir && state === 'running' && (
            <button class="small" onClick={() => ac.current?.abort()} data-testid="cancel-size">
              Cancel
            </button>
          )}
          {dir && state === 'cancelled' && (
            <button class="small" onClick={calc}>
              Calculate again
            </button>
          )}
          {state === 'error' && (
            <span class="error" role="alert">
              {error}
            </span>
          )}
        </dd>
        <dt>Modified</dt>
        <dd>{entry.lastModified ? formatDate(entry.lastModified) : '—'}</dd>
      </dl>
    </Modal>
  );
}
