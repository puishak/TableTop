// Toolbar (spec §4): back, forward, up, refresh, breadcrumb, filter, hidden-files toggle.
import { back, forward, up, canBack, canForward } from '../state/history';
import { current, refresh, loading } from '../state/location';
import { settings, updateSettings } from '../state/settings';
import { Breadcrumb } from './Breadcrumb';
import { FilterBox } from './FilterBox';

export function Toolbar() {
  const cur = current.value;
  return (
    <div class="toolbar" role="toolbar" aria-label="Navigation">
      <button
        class="icon-btn"
        aria-label="Back"
        title="Back (Alt+←)"
        disabled={!canBack.value}
        onClick={back}
      >
        ◀
      </button>
      <button
        class="icon-btn"
        aria-label="Forward"
        title="Forward (Alt+→)"
        disabled={!canForward.value}
        onClick={forward}
      >
        ▶
      </button>
      <button
        class="icon-btn"
        aria-label="Up"
        title="Up (Alt+↑)"
        disabled={!cur || cur.path === ''}
        onClick={up}
      >
        ▲
      </button>
      <button
        class={`icon-btn ${loading.value ? 'spinning' : ''}`}
        aria-label="Refresh"
        title="Refresh (F5)"
        disabled={!cur}
        onClick={() => void refresh()}
      >
        ⟳
      </button>
      <Breadcrumb />
      <FilterBox />
      <button
        class="icon-btn"
        aria-pressed={settings.value.showHidden}
        aria-label="Show hidden files"
        title="Show hidden files (Ctrl+H)"
        onClick={() => updateSettings({ showHidden: !settings.value.showHidden })}
      >
        👁
      </button>
    </div>
  );
}
