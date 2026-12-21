// F-9: the app trash of the current root. Restore puts an item back where it was (recreating its
// folder); Delete permanently and Empty trash ask first.
import { useEffect, useState } from 'preact/hooks';
import { provider } from '../app/services';
import { askConflict } from '../app/fileOps';
import { refresh } from '../state/location';
import { trashView } from '../state/trashView';
import { rootById } from '../state/roots';
import { ask } from './Dialog';
import { enqueue, ops } from '../ops/queue';
import { deleteTrashed, emptyTrash, listTrash, restoreItem, type TrashedItem } from '../ops/trash';
import { basename, dirname } from '../lib/paths';
import { formatDate, formatSize } from '../lib/format';

async function confirm(title: string, message: string, testId: string): Promise<boolean> {
  const r = await ask({
    title,
    message,
    buttons: [
      { id: 'ok', label: 'Delete', danger: true },
      { id: 'cancel', label: 'Cancel', primary: true },
    ],
    cancelId: 'cancel',
    testId,
  });
  return r.id === 'ok';
}

export function TrashView({ rootId }: { rootId: string }) {
  const [items, setItems] = useState<TrashedItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const reload = () => setTick((t) => t + 1);
  // Re-list when the queue drains (a trash or restore that was running when the view opened).
  const busy = ops.value.length > 0;
  useEffect(() => {
    if (!busy) reload();
  }, [busy]);
  useEffect(() => {
    let live = true;
    listTrash(provider, rootId)
      .then((x) => live && setItems(x))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [rootId, tick]);

  const run = async (p: Promise<unknown>) => {
    await p;
    reload();
    await refresh();
  };
  const restore = (i: TrashedItem) =>
    run(
      enqueue(
        `Restore “${basename(i.originalPath)}”`,
        () => restoreItem(provider, i, askConflict),
        (path) =>
          path
            ? { message: `Restored “${basename(path)}” to ${dirname(path) || 'the root folder'}.` }
            : {},
      ),
    );
  const remove = async (i: TrashedItem) => {
    if (
      !(await confirm(
        'Delete permanently?',
        `“${i.name}” will be deleted permanently. This cannot be undone.`,
        'confirm-delete',
      ))
    )
      return;
    await run(
      enqueue(
        `Delete “${i.name}”`,
        () => deleteTrashed(provider, i),
        () => ({
          message: `Deleted “${i.name}”.`,
        }),
      ),
    );
  };
  const empty = async () => {
    const n = items?.length ?? 0;
    if (
      !(await confirm(
        'Empty trash?',
        `${n} ${n === 1 ? 'item' : 'items'} will be deleted permanently. This cannot be undone.`,
        'confirm-empty-trash',
      ))
    )
      return;
    await run(
      enqueue(
        'Empty trash',
        () => emptyTrash(provider, rootId),
        () => ({ message: 'Trash emptied.' }),
      ),
    );
  };

  const name = rootById(rootId)?.info.name ?? '';
  return (
    <section class="trash-view" data-testid="trash-view" aria-label={`Trash of ${name}`}>
      <header class="trash-head">
        <h2>Trash · {name}</h2>
        <button onClick={() => (trashView.value = null)} data-testid="close-trash">
          Back to files
        </button>
        <button
          class="danger"
          disabled={!items?.length}
          onClick={() => void empty()}
          data-testid="empty-trash"
        >
          Empty trash
        </button>
      </header>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      {items && items.length === 0 && (
        <p class="empty" data-testid="trash-empty">
          The trash is empty.
        </p>
      )}
      {items && items.length > 0 && (
        <table class="trash-table">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Original location</th>
              <th scope="col">Deleted</th>
              <th scope="col">Size</th>
              <th scope="col">
                <span class="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.path} data-testid="trash-item" data-name={basename(i.originalPath)}>
                <td>{basename(i.originalPath)}</td>
                <td>{dirname(i.originalPath) || '/'}</td>
                <td>{formatDate(i.deletedAt)}</td>
                <td>{i.kind === 'file' ? formatSize(i.size) : ''}</td>
                <td class="trash-actions">
                  <button onClick={() => void restore(i)} data-testid="restore">
                    Restore
                  </button>
                  <button
                    class="danger"
                    onClick={() => void remove(i)}
                    data-testid="delete-forever"
                  >
                    Delete permanently
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
