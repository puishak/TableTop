import { describe, it, expect } from 'vitest';
import {
  normalize,
  join,
  basename,
  dirname,
  extname,
  splitExt,
  isWithin,
  resolveRelative,
  segments,
  isHidden,
} from '../../src/lib/paths';

describe('paths', () => {
  it('normalizes', () => {
    expect(normalize('')).toBe('');
    expect(normalize('/a//b/./c/')).toBe('a/b/c');
    expect(normalize('a/b/../c')).toBe('a/c');
    expect(normalize('../../a')).toBe('a');
  });
  it('joins', () => {
    expect(join('', 'a')).toBe('a');
    expect(join('a/b', 'c.txt')).toBe('a/b/c.txt');
    expect(join('', '')).toBe('');
  });
  it('splits', () => {
    expect(segments('')).toEqual([]);
    expect(segments('a/b')).toEqual(['a', 'b']);
    expect(basename('a/b/c.jpg')).toBe('c.jpg');
    expect(basename('')).toBe('');
    expect(dirname('a/b/c.jpg')).toBe('a/b');
    expect(dirname('a')).toBe('');
    expect(dirname('')).toBe('');
  });
  it('extensions', () => {
    expect(extname('a/photo.JPG')).toBe('jpg');
    expect(extname('.bashrc')).toBe('');
    expect(extname('noext')).toBe('');
    expect(extname('a.tar.gz')).toBe('gz');
    expect(splitExt('a.b.txt')).toEqual(['a.b', '.txt']);
    expect(splitExt('.env')).toEqual(['.env', '']);
    expect(splitExt('README')).toEqual(['README', '']);
  });
  it('containment', () => {
    expect(isWithin('a/b', 'a')).toBe(true);
    expect(isWithin('a', 'a')).toBe(true);
    expect(isWithin('ab', 'a')).toBe(false);
    expect(isWithin('x', '')).toBe(true);
  });
  it('resolves relative references', () => {
    expect(resolveRelative('notes', './img/a.png')).toBe('notes/img/a.png');
    expect(resolveRelative('notes/sub', '../x.jpg')).toBe('notes/x.jpg');
    expect(resolveRelative('', '../x.jpg')).toBeNull();
    expect(resolveRelative('a', '/b/c')).toBe('b/c');
  });
  it('hidden', () => {
    expect(isHidden('.git')).toBe(true);
    expect(isHidden('a.git')).toBe(false);
  });
});
