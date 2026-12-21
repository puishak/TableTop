// The single gate for rendered HTML (spec §9.2, CLAUDE.md): every HTML string goes through DOMPurify
// before it reaches the DOM. Loaded lazily with the code that needs it.
import DOMPurify from 'dompurify';

export interface SanitizeOpts {
  /**
   * Markdown output: keeps <img> (with src moved to data-md-src, so nothing loads until the resolver
   * supplies an object URL) and disabled task-list checkboxes; external links open in a new tab.
   */
  markdown?: boolean;
}

let mode: SanitizeOpts = {};

export { ID_PREFIX } from './ids';

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  const el = node as Element;
  if (!mode.markdown || !el.tagName) return;
  const tag = el.tagName;
  if (tag === 'IMG') {
    const src = el.getAttribute('src');
    el.removeAttribute('src');
    if (src !== null) el.setAttribute('data-md-src', src);
  } else if (tag === 'INPUT') {
    if (el.getAttribute('type') !== 'checkbox') el.remove();
    else el.setAttribute('disabled', '');
  } else if (tag === 'A') {
    const href = el.getAttribute('href') ?? '';
    if (/^(https?|mailto):/i.test(href)) {
      el.setAttribute('target', '_blank');
      el.setAttribute('rel', 'noopener noreferrer');
    }
  }
});

const ALWAYS_FORBIDDEN = [
  'style',
  'form',
  'button',
  'textarea',
  'select',
  'iframe',
  'frame',
  'object',
  'embed',
  'svg',
  'math',
  'link',
  'meta',
  'base',
  'video',
  'audio',
  'source',
];

export function sanitize(html: string, opts: SanitizeOpts = {}): string {
  mode = opts;
  try {
    return DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: [...ALWAYS_FORBIDDEN, ...(opts.markdown ? [] : ['img', 'input'])],
      FORBID_ATTR: ['style', 'srcset', 'formaction'],
      ALLOW_DATA_ATTR: true,
      SANITIZE_NAMED_PROPS: !!opts.markdown,
    });
  } finally {
    mode = {};
  }
}
