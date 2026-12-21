import { describe, it, expect } from 'vitest';
import { validateName } from '../../src/lib/names';

describe('validateName', () => {
  it('accepts ordinary names', () => {
    for (const n of ['a.txt', 'My notes.md', '.env', 'con-notes.txt', 'COM10.txt', 'ü.md'])
      expect(validateName(n)).toBeNull();
  });
  it('rejects empty', () => {
    expect(validateName('')).toBe('empty');
    expect(validateName('   ')).toBe('empty');
  });
  it('rejects invalid characters', () => {
    for (const c of ['/', '\\', ':', '*', '?', '"', '<', '>', '|'])
      expect(validateName(`a${c}b`)).toBe('invalidChar');
    expect(validateName('a\u0001b')).toBe('invalidChar');
  });
  it('rejects trailing dot or space', () => {
    expect(validateName('a.')).toBe('trailingDotOrSpace');
    expect(validateName('a ')).toBe('trailingDotOrSpace');
  });
  it('rejects Windows reserved names, with or without an extension', () => {
    for (const n of ['CON', 'nul', 'Com1', 'LPT9', 'aux.txt', 'PRN.md'])
      expect(validateName(n)).toBe('reserved');
  });
  it('rejects . and ..', () => {
    expect(validateName('.')).toBe('dotName');
    expect(validateName('..')).toBe('dotName');
  });
});
