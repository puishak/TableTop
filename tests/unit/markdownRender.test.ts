// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { createMarkdown, renderWith } from '../../src/markdown/md';
import { sanitize } from '../../src/markdown/sanitize';

const md = createMarkdown();
const render = (s: string) => renderWith(md, s);
const dom = (html: string) => {
  const d = document.createElement('div');
  d.innerHTML = html;
  return d;
};

describe('sanitize (§9.2)', () => {
  it('strips script, iframe, event handlers and javascript: URLs', () => {
    const out = sanitize(
      '<p onclick="x()">a</p><script>alert(1)</script><iframe src="x"></iframe><a href="javascript:alert(1)">l</a><img src=x onerror="alert(1)">',
    );
    expect(out).not.toMatch(/script|iframe|onclick|onerror|javascript:/i);
    expect(out).not.toContain('<img'); // no images outside Markdown mode
  });
  it('in Markdown mode keeps images without a live src', () => {
    const d = dom(sanitize('<img src="./a.png" onerror="x()">', { markdown: true }));
    const img = d.querySelector('img')!;
    expect(img.getAttribute('src')).toBeNull();
    expect(img.getAttribute('data-md-src')).toBe('./a.png');
    expect(img.getAttribute('onerror')).toBeNull();
  });
  it('drops style and forms', () => {
    expect(sanitize('<style>*{}</style><form><input></form><b style="x">b</b>')).toBe('<b>b</b>');
  });
});

describe('renderMarkdown (MD-1)', () => {
  it('renders GFM: tables, strikethrough, autolinks, task lists, anchors, code fences', () => {
    const r = render(
      [
        '# Title',
        '',
        '~~old~~ https://example.com',
        '',
        '| a | b |',
        '|---|---|',
        '| 1 | 2 |',
        '',
        '- [x] done',
        '- [ ] todo',
        '',
        '```js',
        'const a = 1;',
        '```',
        '',
        '> quote',
      ].join('\n'),
    );
    const d = dom(r.html);
    expect(d.querySelector('h1')?.id).toBe('user-content-title');
    expect(d.querySelector('s')?.textContent).toBe('old');
    const link = d.querySelector('a[href="https://example.com"]')!;
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(d.querySelectorAll('table td')).toHaveLength(2);
    const boxes = d.querySelectorAll('input[type="checkbox"]');
    expect(boxes).toHaveLength(2);
    expect((boxes[0] as HTMLInputElement).checked).toBe(true);
    expect([...boxes].every((b) => b.hasAttribute('disabled'))).toBe(true);
    expect(d.querySelector('pre code.language-js')?.textContent).toBe('const a = 1;\n');
    expect(d.querySelector('blockquote')).not.toBeNull();
    expect(r.outline).toEqual([{ level: 1, text: 'Title', id: 'user-content-title' }]);
  });
  it('sanitizes raw HTML in Markdown', () => {
    const d = dom(
      render('hi <script>window.x=1</script>\n\n<img src="a.png" onerror="window.x=2">').html,
    );
    expect(d.innerHTML).not.toMatch(/<script|onerror/);
    expect(d.querySelector('img')?.getAttribute('data-md-src')).toBe('a.png');
  });
  it('hides front matter and maps source lines after it (MD-8, MD-9)', () => {
    const r = render('---\ntitle: x\n---\n# A\n\npara\n');
    expect(r.meta).toBe('title: x');
    const d = dom(r.html);
    expect(d.textContent).not.toContain('title: x');
    expect(d.querySelector('h1')?.getAttribute('data-line')).toBe('3');
    expect(d.querySelector('p')?.getAttribute('data-line')).toBe('5');
  });
});
