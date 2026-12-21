// Small text glyph icons (no icon fonts or remote images).
import type { Entry } from '../providers/types';
import { extname } from '../lib/paths';

const IMAGE = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp', 'ico', 'svg']);
const VIDEO = new Set(['mp4', 'm4v', 'webm', 'ogv', 'mov', 'mkv']);
const AUDIO = new Set(['mp3', 'wav', 'ogg', 'oga', 'opus', 'flac', 'm4a', 'aac']);

export function entryIcon(e: Pick<Entry, 'name' | 'kind'>): string {
  if (e.kind === 'directory') return '📁';
  const ext = extname(e.name);
  if (IMAGE.has(ext)) return '🖼️';
  if (VIDEO.has(ext)) return '🎞️';
  if (AUDIO.has(ext)) return '🎵';
  if (ext === 'md' || ext === 'markdown' || ext === 'mdx') return '📝';
  if (ext === 'pdf') return '📕';
  return '📄';
}
