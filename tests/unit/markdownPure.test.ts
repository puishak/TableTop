import { describe, it, expect } from 'vitest';
import { splitFrontMatter } from '../../src/markdown/frontmatter';
import { classifyImage, classifyLink } from '../../src/markdown/resolve';
import { slugify } from '../../src/markdown/outline';

describe('splitFrontMatter', () => {
  it('splits YAML front matter', () => {
    const r = splitFrontMatter('---\ntitle: x\ntags: [a]\n---\n# Hi\n');
    expect(r.meta).toBe('title: x\ntags: [a]');
    expect(r.body).toBe('# Hi\n');
    expect(r.lineOffset).toBe(4);
  });
  it('ignores documents without it, or with an unclosed fence', () => {
    expect(splitFrontMatter('# Hi\n---\n').meta).toBeNull();
    expect(splitFrontMatter('---\nno end').meta).toBeNull();
  });
  it('handles CRLF', () => {
    expect(splitFrontMatter('---\r\na: 1\r\n---\r\nbody').meta).toBe('a: 1\r');
  });
});

describe('classifyLink (MD-4)', () => {
  const md = 'notes/readme.md';
  it('anchors, external, invalid schemes', () => {
    expect(classifyLink('#links', md)).toEqual({ kind: 'anchor', id: 'links' });
    expect(classifyLink('https://example.com', md)).toEqual({
      kind: 'external',
      url: 'https://example.com',
    });
    expect(classifyLink('mailto:a@b.c', md).kind).toBe('external');
    expect(classifyLink('javascript:alert(1)', md).kind).toBe('invalid');
    expect(classifyLink('//evil.com/x', md).kind).toBe('invalid');
  });
  it('relative Markdown, folders and files', () => {
    expect(classifyLink('other.md', md)).toEqual({
      kind: 'markdown',
      path: 'notes/other.md',
      hash: '',
    });
    expect(classifyLink('sub/deep.md#part-2', md)).toEqual({
      kind: 'markdown',
      path: 'notes/sub/deep.md',
      hash: 'part-2',
    });
    expect(classifyLink('../photos/', md)).toEqual({ kind: 'folder', path: 'photos' });
    expect(classifyLink('../docs/data.json', md)).toEqual({ kind: 'file', path: 'docs/data.json' });
    expect(classifyLink('my%20note.md', md)).toEqual({
      kind: 'markdown',
      path: 'notes/my note.md',
      hash: '',
    });
  });
  it('rejects links that escape the root', () => {
    expect(classifyLink('../../x.md', md).kind).toBe('invalid');
  });
});

describe('classifyImage (MD-3)', () => {
  it('resolves ./ and ../ against the file folder', () => {
    expect(classifyImage('./img/a.png', 'notes/readme.md')).toEqual({
      kind: 'local',
      path: 'notes/img/a.png',
    });
    expect(classifyImage('../x.jpg', 'notes/sub/deep.md')).toEqual({
      kind: 'local',
      path: 'notes/x.jpg',
    });
  });
  it('blocks remote images and escapes; allows data: images', () => {
    expect(classifyImage('https://x.com/a.png', 'a.md').kind).toBe('blocked');
    expect(classifyImage('//x.com/a.png', 'a.md').kind).toBe('blocked');
    expect(classifyImage('../a.png', 'a.md').kind).toBe('blocked');
    expect(classifyImage('data:image/png;base64,AAAA', 'a.md').kind).toBe('data');
  });
});

describe('slugify', () => {
  it('makes GitHub-style ids', () => {
    expect(slugify('Hello, World!')).toBe('hello-world');
    expect(slugify('  Über  Größe ')).toBe('über-größe');
  });
});
