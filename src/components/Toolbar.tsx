// Toolbar (spec §4): back, forward, up, refresh, breadcrumb, filter, hidden-files toggle.
import { back, forward, up, canBack, canForward } from '../state/history';
import { current, refresh, loading } from '../state/location';
import { settings, updateSettings } from '../state/settings';
import { Breadcrumb } from './Breadcrumb';
import { FilterBox } from './FilterBox';
import { newTextFile } from '../app/newFile';
import { newFolder } from '../app/fileOps';
import { cycleTheme, toggleView } from '../app/polish';
import { isFavorite, toggleFavorite } from '../state/favorites';
import { settingsOpen } from './SettingsPanel';
import { helpOpen } from './HelpOverlay';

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
      <button
        class="icon-btn"
        aria-label="New folder"
        title="New folder (Alt+N)"
        disabled={!cur}
        onClick={() => void newFolder()}
        data-testid="new-folder"
      >
        ＋📁
      </button>
      <button
        class="icon-btn"
        aria-label="New text file"
        title="New text file (Ctrl+Alt+N)"
        disabled={!cur}
        onClick={() => void newTextFile()}
        data-testid="new-file"
      >
        ＋📝
      </button>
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
      <button
        class="icon-btn"
        aria-pressed={isFavorite(cur)}
        aria-label={
          isFavorite(cur) ? 'Remove this folder from favorites' : 'Add this folder to favorites'
        }
        title="Pin this folder to favorites"
        disabled={!cur}
        onClick={() => cur && toggleFavorite(cur)}
        data-testid="pin-folder"
      >
        {isFavorite(cur) ? '★' : '☆'}
      </button>
      <button
        class="icon-btn"
        aria-pressed={settings.value.view === 'grid'}
        aria-label="Grid view"
        title="List / grid view (Alt+G)"
        onClick={toggleView}
        data-testid="view-toggle"
      >
        {settings.value.view === 'grid' ? '▦' : '☰'}
      </button>
      <button
        class="icon-btn"
        aria-pressed={settings.value.previewPane}
        aria-label="Preview pane"
        title="Preview pane (Alt+P)"
        onClick={() => updateSettings({ previewPane: !settings.value.previewPane })}
        data-testid="toggle-preview"
      >
        ◧
      </button>
      <button
        class="icon-btn"
        aria-label={`Theme: ${settings.value.theme}`}
        title={`Theme: ${settings.value.theme} (click to change)`}
        onClick={cycleTheme}
        data-testid="theme-toggle"
      >
        {settings.value.theme === 'dark' ? '🌙' : settings.value.theme === 'light' ? '☀' : '◐'}
      </button>
      <button
        class="icon-btn"
        aria-label="Settings"
        title="Settings"
        onClick={() => (settingsOpen.value = true)}
        data-testid="open-settings"
      >
        ⚙
      </button>
      <button
        class="icon-btn"
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts (?)"
        onClick={() => (helpOpen.value = true)}
        data-testid="open-help"
      >
        ?
      </button>
    </div>
  );
}
