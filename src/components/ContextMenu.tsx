// Context menu for list items (spec §7.1 "menu", §6). Items come from registered providers so later
// milestones can add file operations. ARIA menu with arrow-key navigation.
import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import type { Entry } from '../providers/types';
import { focusList } from '../app/actions';

export interface MenuItem {
  label: string;
  action: () => void;
  shortcut?: string;
  disabled?: boolean;
  separatorBefore?: boolean;
}

type ItemsFor = (targets: Entry[]) => MenuItem[];
const itemProviders: ItemsFor[] = [];
export function addMenuItems(p: ItemsFor): void {
  itemProviders.push(p);
}

export const menu = signal<{ x: number; y: number; items: MenuItem[] } | null>(null);

export function openEntryMenu(x: number, y: number, targets: Entry[]): void {
  const items = itemProviders.flatMap((p) => p(targets));
  if (items.length) menu.value = { x, y, items };
}

function close(refocus = true) {
  menu.value = null;
  // Back to the list, unless the chosen action moved focus somewhere (a dialog, a rename field).
  if (refocus)
    setTimeout(() => {
      const a = document.activeElement;
      if (!a || a === document.body) focusList();
    }, 0);
}

export function ContextMenu() {
  const m = menu.value;
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!m) return;
    ref.current
      ?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')
      ?.focus();
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close(false);
    };
    document.addEventListener('mousedown', onDown, true);
    return () => document.removeEventListener('mousedown', onDown, true);
  }, [m]);
  if (!m) return null;
  // Keep the menu on screen.
  const x = Math.min(m.x, window.innerWidth - 240);
  const y = Math.min(m.y, window.innerHeight - m.items.length * 30 - 16);
  const move = (dir: 1 | -1) => {
    const items = [
      ...(ref.current?.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not([aria-disabled="true"])',
      ) ?? []),
    ];
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + dir + items.length) % items.length]?.focus();
  };
  return (
    <ul
      class="context-menu"
      role="menu"
      ref={ref}
      data-modal-open="true"
      data-testid="context-menu"
      style={{ left: `${x}px`, top: `${Math.max(0, y)}px` }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') close();
        else if (e.key === 'ArrowDown') move(1);
        else if (e.key === 'ArrowUp') move(-1);
        else return;
        e.preventDefault();
      }}
    >
      {m.items.map((it) => (
        <li
          key={it.label}
          role="menuitem"
          tabIndex={-1}
          aria-disabled={it.disabled ? 'true' : undefined}
          class={it.separatorBefore ? 'sep' : ''}
          onClick={() => {
            if (it.disabled) return;
            close();
            it.action();
          }}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !it.disabled) {
              e.preventDefault();
              close();
              it.action();
            }
          }}
        >
          <span>{it.label}</span>
          {it.shortcut && <kbd>{it.shortcut}</kbd>}
        </li>
      ))}
    </ul>
  );
}
