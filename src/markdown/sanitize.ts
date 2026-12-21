// The single gate for rendered HTML (spec §9.2, CLAUDE.md): every HTML string goes through DOMPurify
// before it reaches the DOM. Loaded lazily with the code that needs it.
import DOMPurify from 'dompurify';

export interface SanitizeOpts {
  /** Allow <img> (Markdown); images are re-pointed to object URLs by the resolver afterwards. */
  allowImages?: boolean;
}

export function sanitize(html: string, opts: SanitizeOpts = {}): string {
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      'style',
      'form',
      'input',
      'button',
      'textarea',
      'select',
      'iframe',
      'object',
      'embed',
      'svg',
      'math',
      ...(opts.allowImages ? [] : ['img']),
    ],
    FORBID_ATTR: ['style', 'srcset'],
    ALLOW_DATA_ATTR: true,
  });
}
