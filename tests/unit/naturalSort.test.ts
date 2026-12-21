import { describe, it, expect } from 'vitest';
import { naturalCompare } from '../../src/lib/naturalSort';

describe('naturalCompare', () => {
  it('orders numbers numerically', () => {
    expect(['img10', 'img2', 'img1'].sort(naturalCompare)).toEqual(['img1', 'img2', 'img10']);
  });
  it('is case-insensitive', () => {
    expect(['b', 'A', 'c'].sort(naturalCompare)).toEqual(['A', 'b', 'c']);
  });
  it('is deterministic for case-only differences', () => {
    const a = ['a', 'A'].sort(naturalCompare);
    const b = ['A', 'a'].sort(naturalCompare);
    expect(a).toEqual(b);
  });
});
