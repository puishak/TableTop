// File name validation (spec F-3). Rules follow the strictest platform (Windows) so files stay portable.

const INVALID_CHARS = /[/\\:*?"<>|]/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\x00-\x1f]/;
const RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i;

export type NameError =
  'empty' | 'invalidChar' | 'trailingDotOrSpace' | 'reserved' | 'dotName' | 'tooLong';

/** Returns null when the name is valid, or a reason code. */
export function validateName(name: string): NameError | null {
  if (name.trim() === '') return 'empty';
  if (name === '.' || name === '..') return 'dotName';
  if (INVALID_CHARS.test(name) || CONTROL_CHARS.test(name)) return 'invalidChar';
  if (/[. ]$/.test(name)) return 'trailingDotOrSpace';
  // "CON.txt" is reserved on Windows too: check the part before the first dot.
  const stem = name.split('.')[0] ?? '';
  if (RESERVED.test(stem.trimEnd())) return 'reserved';
  if (name.length > 255) return 'tooLong';
  return null;
}

export function nameErrorMessage(e: NameError): string {
  switch (e) {
    case 'empty':
      return 'The name cannot be empty.';
    case 'dotName':
      return 'The name cannot be "." or "..".';
    case 'invalidChar':
      return 'The name cannot contain / \\ : * ? " < > |';
    case 'trailingDotOrSpace':
      return 'The name cannot end with a dot or a space.';
    case 'reserved':
      return 'That name is reserved by Windows.';
    case 'tooLong':
      return 'The name is too long.';
  }
}
