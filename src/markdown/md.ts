// Markdown pipeline (MD-1, MD-8, MD-9): markdown-it (GFM tables, strikethrough, autolinks, task lists,
// heading anchors, fenced code highlighted by highlight.js) → DOMPurify. Lazy-loaded.
import markdownIt, { type MarkdownIt, type StateCore } from 'markdown-it';
import taskLists from 'markdown-it-task-lists';
import anchor from 'markdown-it-anchor';
import type { HLJSApi } from 'highlight.js';
import { getHljs } from '../lib/highlight';
import { sanitize } from './sanitize';
import { splitFrontMatter } from './frontmatter';
import { outlineFromTokens, slugify, type Heading } from './outline';

import { ID_PREFIX } from './ids';

export interface Rendered {
  /** Sanitized HTML. Images carry data-md-src; block elements carry data-line (source line, 0-based). */
  html: string;
  meta: string | null;
  outline: Heading[];
}

export function createMarkdown(hljs?: HLJSApi): MarkdownIt {
  const md: MarkdownIt = markdownIt({
    html: true,
    linkify: true,
    highlight: (code, lang) => {
      if (!hljs || !lang || !hljs.getLanguage(lang)) return '';
      return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
    },
  });
  md.use(taskLists, { enabled: false });
  md.use(anchor, { slugify });
  // Source-line mapping for scroll sync (MD-8): every block token with a source map gets data-line.
  md.core.ruler.push('source_lines', (state: StateCore) => {
    const offset = (state.env as { lineOffset?: number }).lineOffset ?? 0;
    for (const t of state.tokens) {
      if (t.map && t.block && t.nesting >= 0) t.attrSet('data-line', String(t.map[0] + offset));
    }
  });
  return md;
}

let instance: Promise<MarkdownIt> | null = null;

export async function renderMarkdown(src: string): Promise<Rendered> {
  instance ??= getHljs().then((h) => createMarkdown(h));
  const md = await instance;
  return renderWith(md, src);
}

export function renderWith(md: MarkdownIt, src: string): Rendered {
  const fm = splitFrontMatter(src);
  const env = { lineOffset: fm.lineOffset };
  const tokens = md.parse(fm.body, env);
  return {
    html: sanitize(md.renderer.render(tokens, md.options, env), { markdown: true }),
    meta: fm.meta,
    // DOMPurify prefixes ids (SANITIZE_NAMED_PROPS) so headings can't clobber DOM globals.
    outline: outlineFromTokens(tokens).map((h) => ({
      ...h,
      id: h.id ? `${ID_PREFIX}${h.id}` : '',
    })),
  };
}
