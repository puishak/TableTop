// POSIX-style paths relative to a root. The root itself is "" (spec §2.4).

/** Normalizes a relative path: removes empty and "." segments, resolves "..", and never escapes the root. */
export function normalize(path: string): string {
  const out: string[] = [];
  for (const seg of path.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      out.pop();
      continue;
    }
    out.push(seg);
  }
  return out.join('/');
}

export function join(...parts: string[]): string {
  return normalize(parts.filter((p) => p !== '').join('/'));
}

export function segments(path: string): string[] {
  const n = normalize(path);
  return n === '' ? [] : n.split('/');
}

export function basename(path: string): string {
  const s = segments(path);
  return s[s.length - 1] ?? '';
}

/** The parent of "a/b" is "a"; the parent of "a" is "". The root has no parent ("" too). */
export function dirname(path: string): string {
  const s = segments(path);
  s.pop();
  return s.join('/');
}

/** "photo.jpg" → "jpg"; ".bashrc" → ""; "archive.tar.gz" → "gz". Lower-case. */
export function extname(name: string): string {
  const base = basename(name);
  const i = base.lastIndexOf('.');
  return i <= 0 ? '' : base.slice(i + 1).toLowerCase();
}

/** Splits a file name into stem and extension (with the dot): "a.b.txt" → ["a.b", ".txt"]. */
export function splitExt(name: string): [string, string] {
  const i = name.lastIndexOf('.');
  if (i <= 0) return [name, ''];
  return [name.slice(0, i), name.slice(i)];
}

/** True when `path` is `ancestor` or inside it. */
export function isWithin(path: string, ancestor: string): boolean {
  const p = normalize(path);
  const a = normalize(ancestor);
  return a === '' || p === a || p.startsWith(a + '/');
}

/** Resolves `rel` (e.g. "./img/a.png", "../x.jpg") against a directory. Returns null if it escapes the root. */
export function resolveRelative(baseDir: string, rel: string): string | null {
  if (rel.startsWith('/')) return normalize(rel);
  let depth = segments(baseDir).length;
  for (const seg of rel.split('/')) {
    if (seg === '..') depth--;
    else if (seg !== '' && seg !== '.') depth++;
    if (depth < 0) return null;
  }
  return normalize(`${baseDir}/${rel}`);
}

export function isHidden(name: string): boolean {
  return name.startsWith('.');
}
