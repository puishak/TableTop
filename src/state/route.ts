// URL state (B-13): app.html#/<rootId>/<path>, each path segment URI-encoded.
import type { Loc } from '../providers/types';
import { segments } from '../lib/paths';

export function locToHash(loc: Loc): string {
  const segs = [loc.rootId, ...segments(loc.path)].map(encodeURIComponent);
  return `#/${segs.join('/')}`;
}

export function hashToLoc(hash: string): Loc | null {
  const h = hash.replace(/^#\/?/, '');
  if (h === '') return null;
  try {
    const [root, ...rest] = h
      .split('/')
      .filter((s) => s !== '')
      .map(decodeURIComponent);
    if (!root) return null;
    return { rootId: root, path: rest.join('/') };
  } catch {
    return null;
  }
}
