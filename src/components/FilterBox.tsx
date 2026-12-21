// Name filter for the current folder (B-6). Esc clears.
import { filter } from '../state/location';
import { clampFocus } from '../state/selection';
import { focusList } from '../app/actions';

export function FilterBox() {
  return (
    <input
      type="search"
      class="filter"
      placeholder="Filter"
      aria-label="Filter by name"
      data-testid="filter"
      value={filter.value}
      onInput={(e) => {
        filter.value = (e.target as HTMLInputElement).value;
        clampFocus();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          filter.value = '';
          focusList();
        } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
          e.preventDefault();
          focusList();
        }
      }}
    />
  );
}

export function focusFilter(): void {
  document.querySelector<HTMLInputElement>('[data-testid="filter"]')?.focus();
}
