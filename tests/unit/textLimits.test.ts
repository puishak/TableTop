import { describe, it, expect } from 'vitest';
import {
  loadText,
  looksBinary,
  READ_ONLY_OVER,
  TRUNCATE_OVER,
  TRUNCATE_TO,
} from '../../src/media/textLimits';

/** A Blob-like that reports a huge size without allocating it. */
function fakeBlob(size: number): Blob {
  const small = new Blob(['x'.repeat(16)]);
  return {
    size,
    slice: (a: number, b: number) => new Blob(['y'.repeat(Math.min(b, size) - a)]),
    text: async () => {
      throw new Error('should not read the whole file');
    },
    arrayBuffer: () => small.arrayBuffer(),
  } as unknown as Blob;
}

describe('loadText', () => {
  it('reads small files fully and editable', async () => {
    expect(await loadText(new Blob(['hello']))).toEqual({
      text: 'hello',
      readOnly: false,
      truncated: false,
    });
  });
  it('marks files over 5 MB read-only', async () => {
    const r = await loadText(new Blob(['a'.repeat(READ_ONLY_OVER + 1)]));
    expect(r.readOnly).toBe(true);
    expect(r.truncated).toBe(false);
  });
  it('shows only the first 1 MB of files over 50 MB, without reading them whole', async () => {
    const r = await loadText(fakeBlob(TRUNCATE_OVER + 1));
    expect(r.truncated).toBe(true);
    expect(r.readOnly).toBe(true);
    expect(r.text.length).toBe(TRUNCATE_TO);
  });
});

describe('looksBinary', () => {
  it('detects NUL bytes', async () => {
    expect(await looksBinary(new Blob([new Uint8Array([65, 0, 66])]))).toBe(true);
    expect(await looksBinary(new Blob(['plain text\nline 2\t tab']))).toBe(false);
    expect(await looksBinary(new Blob([]))).toBe(false);
  });
});
