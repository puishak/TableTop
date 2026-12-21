// B-11: pinned folders, persisted with the settings.
import { computed } from '@preact/signals';
import type { Loc } from '../providers/types';
import { settings, updateSettings } from './settings';
import { roots } from './roots';

const same = (a: Loc, b: Loc) => a.rootId === b.rootId && a.path === b.path;

/** Favorites whose root is still in the sidebar. */
export const favorites = computed(() =>
  settings.value.favorites.filter((f) => roots.value.some((r) => r.info.id === f.rootId)),
);

export function isFavorite(loc: Loc | null): boolean {
  return !!loc && settings.value.favorites.some((f) => same(f, loc));
}

export function toggleFavorite(loc: Loc): void {
  const list = settings.value.favorites;
  updateSettings({
    favorites: isFavorite(loc)
      ? list.filter((f) => !same(f, loc))
      : [...list, { rootId: loc.rootId, path: loc.path }],
  });
}

export function removeFavorite(loc: Loc): void {
  updateSettings({ favorites: settings.value.favorites.filter((f) => !same(f, loc)) });
}
