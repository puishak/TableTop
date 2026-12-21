// "?" help overlay (spec §9.3): every keyboard shortcut.
import { signal } from '@preact/signals';
import { Modal } from './Modal';

export const helpOpen = signal(false);

const GROUPS: { title: string; keys: [string, string][] }[] = [
  {
    title: 'Browsing',
    keys: [
      ['↑ ↓ (← → in the grid)', 'Move focus'],
      ['Shift + arrows', 'Extend the selection'],
      ['Space', 'Toggle selection'],
      ['Ctrl+A', 'Select all'],
      ['Enter', 'Open'],
      ['Ctrl+Enter / middle-click', 'Open in a new tab'],
      ['Shift+Enter', 'Open in a new window'],
      ['Alt+↑ / Backspace', 'Up one folder'],
      ['Alt+← / Alt+→', 'Back / forward'],
      ['F5', 'Refresh'],
      ['Ctrl+L', 'Edit the path'],
      ['Ctrl+F or type', 'Filter by name (Esc clears)'],
      ['Ctrl+H', 'Show hidden files'],
      ['Alt+P', 'Preview pane'],
      ['Alt+G', 'List / grid view'],
      ['Shift+F10 / Menu key', 'Context menu'],
      ['Alt+Enter', 'Properties'],
      ['?', 'This help'],
    ],
  },
  {
    title: 'File operations',
    keys: [
      ['Alt+N', 'New folder'],
      ['Ctrl+Alt+N', 'New text file'],
      ['F2', 'Rename'],
      ['Ctrl+C / Ctrl+X / Ctrl+V', 'Copy / cut / paste'],
      ['Ctrl+D', 'Duplicate'],
      ['Delete', 'Move to the trash (undo for 8 s)'],
      ['Shift+Delete', 'Delete permanently'],
      ['Drag (Ctrl: copy)', 'Move or copy into a folder'],
    ],
  },
  {
    title: 'Lightbox',
    keys: [
      ['← → / Home / End', 'Previous / next / first / last'],
      ['Space', 'Play / pause video'],
      ['Shift+← / Shift+→', 'Seek −5 s / +5 s'],
      [', / .', 'Previous / next frame'],
      ['Z / double-click', 'Toggle 100% zoom'],
      ['R', 'Rotate'],
      ['I', 'Info panel'],
      ['F', 'Fullscreen'],
      ['T', 'Filmstrip'],
      ['Delete / F2', 'Trash / rename the item'],
      ['Ctrl+Enter', 'Open in a new tab'],
      ['Esc', 'Close'],
    ],
  },
  {
    title: 'Documents',
    keys: [
      ['Ctrl+E', 'Read → Edit → Split'],
      ['Ctrl+S', 'Save'],
      ['Esc', 'Close'],
    ],
  },
];

export function HelpHost() {
  if (!helpOpen.value) return null;
  return (
    <Modal
      title="Keyboard shortcuts"
      onClose={() => (helpOpen.value = false)}
      testId="help-overlay"
      wide
    >
      <div class="help-groups">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <h3>{g.title}</h3>
            <table class="help-table">
              <tbody>
                {g.keys.map(([k, what]) => (
                  <tr key={k}>
                    <th scope="row">
                      <kbd>{k}</kbd>
                    </th>
                    <td>{what}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </Modal>
  );
}
