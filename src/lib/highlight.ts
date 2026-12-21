// Lazy syntax highlighting: highlight.js core plus about 20 common languages, loaded on first use.
import type { HLJSApi } from 'highlight.js';

let loading: Promise<HLJSApi> | null = null;

/** highlight.js core with the bundled languages, loaded on first use. */
export function getHljs(): Promise<HLJSApi> {
  loading ??= (async () => {
    const { default: hljs } = await import('highlight.js/lib/core');
    const langs = await Promise.all([
      import('highlight.js/lib/languages/javascript'),
      import('highlight.js/lib/languages/typescript'),
      import('highlight.js/lib/languages/json'),
      import('highlight.js/lib/languages/xml'),
      import('highlight.js/lib/languages/css'),
      import('highlight.js/lib/languages/python'),
      import('highlight.js/lib/languages/csharp'),
      import('highlight.js/lib/languages/powershell'),
      import('highlight.js/lib/languages/bash'),
      import('highlight.js/lib/languages/shell'),
      import('highlight.js/lib/languages/sql'),
      import('highlight.js/lib/languages/yaml'),
      import('highlight.js/lib/languages/ini'),
      import('highlight.js/lib/languages/markdown'),
      import('highlight.js/lib/languages/java'),
      import('highlight.js/lib/languages/c'),
      import('highlight.js/lib/languages/cpp'),
      import('highlight.js/lib/languages/go'),
      import('highlight.js/lib/languages/rust'),
      import('highlight.js/lib/languages/ruby'),
      import('highlight.js/lib/languages/php'),
      import('highlight.js/lib/languages/diff'),
      import('highlight.js/lib/languages/dos'),
    ]);
    const names = [
      'javascript',
      'typescript',
      'json',
      'xml',
      'css',
      'python',
      'csharp',
      'powershell',
      'bash',
      'shell',
      'sql',
      'yaml',
      'ini',
      'markdown',
      'java',
      'c',
      'cpp',
      'go',
      'rust',
      'ruby',
      'php',
      'diff',
      'dos',
    ];
    langs.forEach((m, i) => hljs.registerLanguage(names[i]!, m.default));
    hljs.registerAliases(['js', 'jsx', 'mjs'], { languageName: 'javascript' });
    hljs.registerAliases(['ts', 'tsx'], { languageName: 'typescript' });
    hljs.registerAliases(['html', 'svg'], { languageName: 'xml' });
    hljs.registerAliases(['sh', 'zsh'], { languageName: 'bash' });
    hljs.registerAliases(['py'], { languageName: 'python' });
    hljs.registerAliases(['cs'], { languageName: 'csharp' });
    hljs.registerAliases(['ps1', 'ps'], { languageName: 'powershell' });
    hljs.registerAliases(['yml'], { languageName: 'yaml' });
    hljs.registerAliases(['toml'], { languageName: 'ini' });
    hljs.registerAliases(['md'], { languageName: 'markdown' });
    hljs.registerAliases(['rs'], { languageName: 'rust' });
    hljs.registerAliases(['rb'], { languageName: 'ruby' });
    return hljs;
  })();
  return loading;
}

/** Largest text that gets highlighted; bigger files are shown plain to stay responsive. */
export const HIGHLIGHT_LIMIT = 512 * 1024;

/**
 * Returns highlighted, sanitized HTML, or null when the language is unknown or the text is too large.
 */
export async function highlight(code: string, language: string | null): Promise<string | null> {
  if (!language || code.length > HIGHLIGHT_LIMIT) return null;
  const hljs = await getHljs();
  if (!hljs.getLanguage(language)) return null;
  const { sanitize } = await import('../markdown/sanitize');
  // highlight.js escapes the source; DOMPurify still gates the markup (all rendered HTML does).
  return sanitize(hljs.highlight(code, { language, ignoreIllegals: true }).value);
}
