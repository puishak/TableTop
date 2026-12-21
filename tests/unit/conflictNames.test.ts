import { describe, it, expect } from 'vitest';
import { uniqueName, copyName } from '../../src/lib/conflictNames';

describe('uniqueName', () => {
  it('returns the name when free', () => {
    expect(uniqueName('a.txt', ['b.txt'])).toBe('a.txt');
  });
  it('adds (2), (3)', () => {
    expect(uniqueName('a.txt', ['a.txt'])).toBe('a (2).txt');
    expect(uniqueName('a.txt', ['a.txt', 'a (2).txt'])).toBe('a (3).txt');
  });
  it('is case-insensitive', () => {
    expect(uniqueName('A.TXT', ['a.txt'])).toBe('A (2).TXT');
  });
  it('folders keep dots in the name', () => {
    expect(uniqueName('New folder', ['New folder'], true)).toBe('New folder (2)');
    expect(uniqueName('v1.2', ['v1.2'], true)).toBe('v1.2 (2)');
  });
  it('does not stack counters', () => {
    expect(uniqueName('a (2).txt', ['a (2).txt'])).toBe('a (3).txt');
  });
});

describe('copyName', () => {
  it('adds (copy), then (copy 2)', () => {
    expect(copyName('a.txt', ['a.txt'])).toBe('a (copy).txt');
    expect(copyName('a.txt', ['a.txt', 'a (copy).txt'])).toBe('a (copy 2).txt');
    expect(copyName('dir', ['dir'], true)).toBe('dir (copy)');
  });
});
