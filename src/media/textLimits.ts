// Text size limits (spec §7.2): over 5 MB opens read-only; over 50 MB shows only the first 1 MB.
export const READ_ONLY_OVER = 5 * 1024 * 1024;
export const TRUNCATE_OVER = 50 * 1024 * 1024;
export const TRUNCATE_TO = 1024 * 1024;

export interface TextLoad {
  text: string;
  readOnly: boolean;
  truncated: boolean;
}

export async function loadText(file: Blob): Promise<TextLoad> {
  if (file.size > TRUNCATE_OVER) {
    return { text: await file.slice(0, TRUNCATE_TO).text(), readOnly: true, truncated: true };
  }
  return { text: await file.text(), readOnly: file.size > READ_ONLY_OVER, truncated: false };
}

/** Heuristic: NUL bytes or many control characters in the first 8 KB mean binary. */
export async function looksBinary(file: Blob): Promise<boolean> {
  const bytes = new Uint8Array(await file.slice(0, 8192).arrayBuffer());
  let control = 0;
  for (const b of bytes) {
    if (b === 0) return true;
    if (b < 9 || (b > 13 && b < 32)) control++;
  }
  return bytes.length > 0 && control / bytes.length > 0.1;
}
