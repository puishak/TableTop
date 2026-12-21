// Settings panel (spec §4 toolbar ⚙): every persisted preference in one place.
import { signal } from '@preact/signals';
import { Modal } from './Modal';
import { settings, updateSettings, type Settings } from '../state/settings';
import { helpOpen } from './HelpOverlay';

export const settingsOpen = signal(false);

type BoolKey = {
  [K in keyof Settings]: Settings[K] extends boolean ? K : never;
}[keyof Settings];

const TOGGLES: { key: BoolKey; label: string }[] = [
  { key: 'showHidden', label: 'Show hidden files (Ctrl+H)' },
  { key: 'previewPane', label: 'Show the preview pane (Alt+P)' },
  { key: 'lightboxWrap', label: 'Lightbox wraps around at the ends' },
  { key: 'videoAutoplay', label: 'Play videos automatically in the lightbox' },
  { key: 'audioInLightbox', label: 'Include audio files in the lightbox' },
  { key: 'filmstrip', label: 'Show the lightbox filmstrip (T)' },
  { key: 'mdOutline', label: 'Show the Markdown outline' },
];

export function SettingsHost() {
  if (!settingsOpen.value) return null;
  const s = settings.value;
  return (
    <Modal title="Settings" onClose={() => (settingsOpen.value = false)} testId="settings-panel">
      <form class="settings-form" onSubmit={(e) => e.preventDefault()}>
        <fieldset>
          <legend>Appearance</legend>
          <label>
            Theme{' '}
            <select
              data-autofocus
              value={s.theme}
              data-testid="setting-theme"
              onChange={(e) =>
                updateSettings({
                  theme: (e.target as HTMLSelectElement).value as Settings['theme'],
                })
              }
            >
              <option value="system">Same as the system</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <label>
            View{' '}
            <select
              value={s.view}
              data-testid="setting-view"
              onChange={(e) =>
                updateSettings({ view: (e.target as HTMLSelectElement).value as Settings['view'] })
              }
            >
              <option value="list">List</option>
              <option value="grid">Grid (thumbnails)</option>
            </select>
          </label>
          <label>
            Markdown opens in{' '}
            <select
              value={s.mdMode}
              onChange={(e) =>
                updateSettings({
                  mdMode: (e.target as HTMLSelectElement).value as Settings['mdMode'],
                })
              }
            >
              <option value="read">Read</option>
              <option value="edit">Edit</option>
              <option value="split">Split</option>
            </select>
          </label>
        </fieldset>
        <fieldset>
          <legend>Behaviour</legend>
          {TOGGLES.map((t) => (
            <label key={t.key} class="check">
              <input
                type="checkbox"
                checked={s[t.key]}
                data-testid={`setting-${t.key}`}
                onChange={(e) =>
                  updateSettings({ [t.key]: (e.target as HTMLInputElement).checked })
                }
              />{' '}
              {t.label}
            </label>
          ))}
        </fieldset>
        <p>
          <button
            type="button"
            class="link-btn"
            onClick={() => {
              settingsOpen.value = false;
              helpOpen.value = true;
            }}
          >
            Keyboard shortcuts (?)
          </button>
        </p>
      </form>
    </Modal>
  );
}
