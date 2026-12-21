// Granted roots and their permission state (B-1…B-3).
import { signal } from '@preact/signals';
import { provider } from '../app/services';
import type { RootInfo } from '../providers/types';
import { isFsError } from '../providers/errors';

export interface RootView {
  info: RootInfo;
  granted: boolean;
}

export const roots = signal<RootView[]>([]);
export const rootsLoaded = signal(false);

export async function loadRoots(): Promise<void> {
  const list = await provider.listRoots();
  roots.value = await Promise.all(
    list.map(async (info) => ({
      info,
      granted: await provider.ensurePermission(info.id, 'readwrite'),
    })),
  );
  rootsLoaded.value = true;
}

/** B-1: opens the picker (needs a user gesture). Resolves null if the user cancelled. */
export async function addRoot(): Promise<RootInfo | null> {
  try {
    const info = await provider.addRoot();
    await loadRoots();
    return info;
  } catch (e) {
    if (isFsError(e, 'Aborted')) return null;
    throw e;
  }
}

/** B-2: one click restores access (called from a click handler, so requestPermission may prompt). */
export async function reconnect(rootId: string): Promise<boolean> {
  const ok = await provider.ensurePermission(rootId, 'readwrite');
  roots.value = roots.value.map((r) => (r.info.id === rootId ? { ...r, granted: ok } : r));
  return ok;
}

/** B-3: forgets the root. Never touches disk. */
export async function removeRoot(rootId: string): Promise<void> {
  await provider.removeRoot(rootId);
  roots.value = roots.value.filter((r) => r.info.id !== rootId);
}

export function rootById(id: string): RootView | undefined {
  return roots.value.find((r) => r.info.id === id);
}
