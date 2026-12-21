// Sidebar (spec §4, B-1…B-3): granted roots with lock/Reconnect, add and remove. ARIA tree.
import { useState } from 'preact/hooks';
import { roots, addRoot, reconnect, removeRoot, loadRoots } from '../state/roots';
import { current, clearLocation, refresh } from '../state/location';
import { navigate } from '../state/history';
import { devProvider, provider } from '../app/services';
import { trashView } from '../state/trashView';

export function Sidebar() {
  const cur = current.value;
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<unknown>) => () => {
    setError(null);
    fn().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };

  const onAdd = run(async () => {
    const info = await addRoot();
    if (info) await navigate({ rootId: info.id, path: '' });
  });

  return (
    <nav class="sidebar" aria-label="Folders">
      <div class="sidebar-heading" id="roots-heading">
        Roots
      </div>
      <ul role="tree" aria-labelledby="roots-heading" class="tree" data-testid="roots">
        {roots.value.map((r) => {
          const active = cur?.rootId === r.info.id;
          return (
            <li
              key={r.info.id}
              role="treeitem"
              aria-selected={active}
              class={`root ${active ? 'active' : ''} ${r.granted ? '' : 'locked'}`}
              data-root-id={r.info.id}
            >
              <button
                class="root-name"
                title={r.info.name}
                onClick={run(async () => {
                  if (!r.granted && !(await reconnect(r.info.id))) return;
                  await navigate({ rootId: r.info.id, path: '' });
                })}
              >
                <span aria-hidden="true">{r.granted ? '📁' : '🔒'}</span> {r.info.name}
              </button>
              {!r.granted && (
                <button
                  class="small"
                  data-testid="reconnect"
                  onClick={run(async () => {
                    if (await reconnect(r.info.id)) {
                      if (cur?.rootId === r.info.id) await refresh();
                      else if (!cur) await navigate({ rootId: r.info.id, path: '' });
                    }
                  })}
                >
                  Reconnect
                </button>
              )}
              <button
                class="icon-btn remove"
                aria-label={`Remove ${r.info.name}`}
                title="Remove from list (does not touch disk)"
                onClick={run(async () => {
                  await removeRoot(r.info.id);
                  if (cur?.rootId === r.info.id) {
                    const next = roots.value.find((x) => x.granted);
                    if (next) await navigate({ rootId: next.info.id, path: '' }, { replace: true });
                    else {
                      clearLocation();
                      history.replaceState(history.state, '', '#');
                    }
                  }
                })}
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
      {cur && !provider.capabilities().realTrash && (
        <button
          class={`trash-link ${trashView.value === cur.rootId ? 'active' : ''}`}
          aria-pressed={trashView.value === cur.rootId}
          onClick={() => (trashView.value = trashView.value === cur.rootId ? null : cur.rootId)}
          data-testid="open-trash"
        >
          <span aria-hidden="true">🗑</span> Trash
        </button>
      )}
      <button class="add-root" onClick={onAdd} data-testid="add-root">
        + Add folder
      </button>
      {(import.meta.env.DEV || import.meta.env.MODE === 'e2e') && (
        <button
          class="add-root"
          data-testid="add-demo-root"
          onClick={run(async () => {
            const { addDemoRoot } = await import('../dev/seed');
            const info = await addDemoRoot(devProvider());
            await loadRoots();
            await navigate({ rootId: info.id, path: '' });
          })}
        >
          + Add demo root (OPFS)
        </button>
      )}
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
    </nav>
  );
}
