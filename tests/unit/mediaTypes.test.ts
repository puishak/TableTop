import { describe, it, expect } from 'vitest';
import { categoryOf, languageOf, mimeOf, isMedia } from '../../src/media/types';

describe('categoryOf', () => {
  it('detects by extension, case-insensitively', () => {
    expect(categoryOf('a.JPG')).toBe('image');
    expect(categoryOf('a.svg')).toBe('image');
    expect(categoryOf('a.webm')).toBe('video');
    expect(categoryOf('a.mkv')).toBe('video');
    expect(categoryOf('a.flac')).toBe('audio');
    expect(categoryOf('a.pdf')).toBe('pdf');
    expect(categoryOf('a.md')).toBe('markdown');
    expect(categoryOf('a.mdx')).toBe('markdown');
    expect(categoryOf('a.html')).toBe('text');
    expect(categoryOf('a.ps1')).toBe('text');
    expect(categoryOf('a.xyz')).toBe('unsupported');
    expect(categoryOf('archive.zip')).toBe('unsupported');
  });
  it('treats dotfiles and well-known names as text', () => {
    expect(categoryOf('.gitignore')).toBe('text');
    expect(categoryOf('.hidden-config')).toBe('text');
    expect(categoryOf('LICENSE')).toBe('text');
    expect(categoryOf('noext')).toBe('unsupported');
  });
  it('media = images and videos', () => {
    expect(isMedia('a.png')).toBe(true);
    expect(isMedia('a.mp4')).toBe(true);
    expect(isMedia('a.mp3')).toBe(false);
  });
});

describe('languageOf / mimeOf', () => {
  it('maps languages', () => {
    expect(languageOf('a.ts')).toBe('typescript');
    expect(languageOf('a.html')).toBe('xml');
    expect(languageOf('a.txt')).toBeNull();
  });
  it('maps MIME types', () => {
    expect(mimeOf('a.mov')).toBe('video/quicktime');
    expect(mimeOf('a.xyz')).toBe('');
  });
});
