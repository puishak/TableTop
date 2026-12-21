// Table of contents from headings (MD-5).
export interface Heading {
  level: number;
  text: string;
  id: string;
}

/** Minimal structural view of markdown-it tokens (so this stays testable without the library). */
interface Tok {
  type: string;
  tag: string;
  content: string;
  attrGet(name: string): string | number | null;
}

export function outlineFromTokens(tokens: readonly Tok[]): Heading[] {
  const out: Heading[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.type !== 'heading_open') continue;
    const inline = tokens[i + 1];
    out.push({
      level: Number(t.tag.slice(1)),
      text: inline?.content ?? '',
      id: String(t.attrGet('id') ?? ''),
    });
  }
  return out;
}

/** GitHub-style slug: lower-case, spaces → "-", punctuation removed. */
export function slugify(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s+/g, '-');
}
