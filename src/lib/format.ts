// Display formatting for sizes, dates and type labels.
import { extname } from './paths';

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

export function formatSize(bytes: number | undefined): string {
  if (bytes === undefined) return '';
  let n = bytes;
  let u = 0;
  while (n >= 1024 && u < UNITS.length - 1) {
    n /= 1024;
    u++;
  }
  return u === 0 ? `${n} B` : `${n < 10 ? n.toFixed(1) : Math.round(n)} ${UNITS[u]}`;
}

const dateFmt = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatDate(ms: number | undefined): string {
  return ms === undefined ? '' : dateFmt.format(ms);
}

export function typeLabel(name: string, kind: 'file' | 'directory'): string {
  if (kind === 'directory') return 'Folder';
  const ext = extname(name);
  return ext ? `${ext.toUpperCase()} file` : 'File';
}
