// F-9: which root's trash is shown in the main area (null: the file list). Leaving the folder closes it.
import { signal } from '@preact/signals';
import { onLocationChange } from './location';

export const trashView = signal<string | null>(null);

onLocationChange((_loc, isRefresh) => {
  if (!isRefresh) trashView.value = null;
});
