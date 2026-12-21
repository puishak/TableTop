// "Open in new tab/window" (spec §7.1): always through viewer.html?root=…&path=… (CLAUDE.md rule 4),
// never blob: URLs. Folders open the explorer at that folder.
import type { Entry, Loc } from '../providers/types';
import { extensionUrl, openTab, openWindow } from '../lib/chromeApi';
import { locToHash } from '../state/route';

export function viewerUrl(loc: Loc): string {
  const q = new URLSearchParams({ root: loc.rootId, path: loc.path });
  return extensionUrl(`viewer.html?${q.toString()}`);
}

function urlFor(loc: Loc, kind: Entry['kind']): string {
  return kind === 'directory' ? extensionUrl(`app.html${locToHash(loc)}`) : viewerUrl(loc);
}

export function openInNewTab(loc: Loc, kind: Entry['kind'] = 'file'): Promise<void> {
  return openTab(urlFor(loc, kind));
}

export function openInNewWindow(loc: Loc, kind: Entry['kind'] = 'file'): Promise<void> {
  return openWindow(urlFor(loc, kind));
}
