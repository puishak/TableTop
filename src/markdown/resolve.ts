// Relative link and image resolution for Markdown (MD-3, MD-4). Pure: paths only, no I/O.
import { dirname, resolveRelative } from '../lib/paths';
import { categoryOf } from '../media/types';

export type LinkTarget =
  | { kind: 'anchor'; id: string }
  | { kind: 'external'; url: string }
  | { kind: 'markdown'; path: string; hash: string }
  | { kind: 'folder'; path: string }
  | { kind: 'file'; path: string }
  | { kind: 'invalid' };

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Classifies a link in the Markdown file at `mdPath` (a root-relative path). */
export function classifyLink(href: string, mdPath: string): LinkTarget {
  const h = href.trim();
  if (h === '') return { kind: 'invalid' };
  if (h.startsWith('#')) return { kind: 'anchor', id: decode(h.slice(1)) };
  if (SCHEME.test(h)) {
    return /^(https?|mailto):/i.test(h) ? { kind: 'external', url: h } : { kind: 'invalid' };
  }
  if (h.startsWith('//')) return { kind: 'invalid' }; // protocol-relative: would be a network request
  const hashAt = h.indexOf('#');
  const noHash = hashAt >= 0 ? h.slice(0, hashAt) : h;
  const hash = hashAt >= 0 ? decode(h.slice(hashAt + 1)) : '';
  const pathPart = decode(noHash.split('?')[0]!);
  const resolved = resolveRelative(dirname(mdPath), pathPart);
  if (resolved === null) return { kind: 'invalid' }; // escapes the root
  if (pathPart.endsWith('/') || pathPart === '.' || pathPart === '..')
    return { kind: 'folder', path: resolved };
  if (categoryOf(resolved) === 'markdown') return { kind: 'markdown', path: resolved, hash };
  return { kind: 'file', path: resolved };
}

export type ImageSource =
  | { kind: 'local'; path: string }
  | { kind: 'data'; url: string }
  | { kind: 'blocked'; reason: string };

/** Where an image in the Markdown file at `mdPath` comes from. Remote images are blocked (no network). */
export function classifyImage(src: string, mdPath: string): ImageSource {
  const s = src.trim();
  if (/^data:image\//i.test(s)) return { kind: 'data', url: s };
  if (SCHEME.test(s) || s.startsWith('//'))
    return { kind: 'blocked', reason: 'Remote images are not loaded.' };
  const path = resolveRelative(dirname(mdPath), decode(s.split(/[?#]/)[0]!));
  if (path === null || path === '') return { kind: 'blocked', reason: 'Outside the root folder.' };
  return { kind: 'local', path };
}
