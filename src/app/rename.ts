// F-3 rename: validation (invalid characters, reserved names, trailing dot/space, collisions) and commit.
import { provider } from './services';
import { current, entries, refresh } from '../state/location';
import { selectPath } from '../state/selection';
import { nameErrorMessage, validateName } from '../lib/names';
import { dirname, join } from '../lib/paths';
import type { Entry } from '../providers/types';

/** Error text for renaming `entry` to `name` in the current folder, or null when it's fine. */
export function renameError(
  entry: Pick<Entry, 'name' | 'path'>,
  name: string,
  siblings = entries.value,
): string | null {
  const bad = validateName(name);
  if (bad) return nameErrorMessage(bad);
  const clash = siblings.find(
    (e) => e.path !== entry.path && e.name.toLowerCase() === name.toLowerCase(),
  );
  return clash ? `There is already an item named "${clash.name}" here.` : null;
}

/** Renames in the current root and selects the result. Resolves with the new path. */
export async function commitRename(path: string, name: string): Promise<string> {
  const c = current.value;
  if (!c) return path;
  await provider.rename(c.rootId, path, name);
  const next = join(dirname(path), name);
  await refresh();
  selectPath(next);
  return next;
}
