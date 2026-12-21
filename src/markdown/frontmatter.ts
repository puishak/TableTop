// YAML front matter (MD-9): hidden in Read mode, shown as a small collapsible block.

export interface FrontMatter {
  /** Raw YAML between the fences, or null when there is none. */
  meta: string | null;
  /** The Markdown after the front matter. */
  body: string;
  /** Lines removed from the top (for source-line mapping). */
  lineOffset: number;
}

const OPEN = /^---[ \t]*\r?\n/;

export function splitFrontMatter(src: string): FrontMatter {
  if (!OPEN.test(src)) return { meta: null, body: src, lineOffset: 0 };
  const lines = src.split('\n');
  for (let i = 1; i < lines.length; i++) {
    if (/^(---|\.\.\.)[ \t]*\r?$/.test(lines[i]!)) {
      return {
        meta: lines.slice(1, i).join('\n'),
        body: lines.slice(i + 1).join('\n'),
        lineOffset: i + 1,
      };
    }
  }
  return { meta: null, body: src, lineOffset: 0 };
}
