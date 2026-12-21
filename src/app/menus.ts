// Context-menu items for opening files (spec §7.1).
import { addMenuItems } from '../components/ContextMenu';
import { openEntry } from './actions';
import { openInNewTab, openInNewWindow } from './open';
import { current } from '../state/location';
import { provider } from './services';
import { canSaveCopy, saveCopy } from '../providers/saveCopy';

addMenuItems((targets) => {
  const c = current.value;
  const one = targets.length === 1 ? targets[0] : undefined;
  if (!c || !one) return [];
  const loc = { rootId: c.rootId, path: one.path };
  return [
    { label: 'Open', shortcut: 'Enter', action: () => openEntry(one) },
    {
      label: 'Open in new tab',
      shortcut: 'Ctrl+Enter',
      action: () => void openInNewTab(loc, one.kind),
    },
    {
      label: 'Open in new window',
      shortcut: 'Shift+Enter',
      action: () => void openInNewWindow(loc, one.kind),
    },
    ...(one.kind === 'file' && canSaveCopy()
      ? [
          {
            label: 'Save a copy…',
            action: () => void saveCopy(provider, c.rootId, one.path).catch(() => {}),
          },
        ]
      : []),
  ];
});
