// Providers throw FsError. UI and ops code switch on `code`, never on DOMException names.

export type FsErrorCode =
  | 'NotFound'
  | 'Exists'
  | 'NotAllowed'
  | 'InvalidName'
  | 'Aborted'
  | 'TypeMismatch'
  | 'Unsupported'
  | 'Io';

export class FsError extends Error {
  readonly code: FsErrorCode;
  readonly path: string;
  constructor(code: FsErrorCode, path: string, message?: string) {
    super(message ?? defaultMessage(code, path));
    this.name = 'FsError';
    this.code = code;
    this.path = path;
  }
}

function defaultMessage(code: FsErrorCode, path: string): string {
  const p = path === '' ? 'the root folder' : `"${path}"`;
  switch (code) {
    case 'NotFound':
      return `${p} was not found.`;
    case 'Exists':
      return `${p} already exists.`;
    case 'NotAllowed':
      return `Access to ${p} was denied.`;
    case 'InvalidName':
      return `${p} is not a valid name.`;
    case 'Aborted':
      return `The operation on ${p} was cancelled.`;
    case 'TypeMismatch':
      return `${p} is not the expected kind of item.`;
    case 'Unsupported':
      return `This operation is not supported for ${p}.`;
    case 'Io':
      return `Could not read or write ${p}.`;
  }
}

export function isFsError(e: unknown, code?: FsErrorCode): e is FsError {
  return e instanceof FsError && (code === undefined || e.code === code);
}

/** Maps a DOMException (or anything thrown) to an FsError for `path`. */
export function toFsError(e: unknown, path: string): FsError {
  if (e instanceof FsError) return e;
  const name = (e as { name?: string } | null)?.name ?? '';
  const msg = (e as { message?: string } | null)?.message;
  switch (name) {
    case 'NotFoundError':
      return new FsError('NotFound', path);
    case 'NotAllowedError':
    case 'SecurityError':
    case 'NoModificationAllowedError':
      return new FsError('NotAllowed', path);
    case 'TypeMismatchError':
      return new FsError('TypeMismatch', path);
    case 'AbortError':
      return new FsError('Aborted', path);
    case 'InvalidModificationError':
      return new FsError('Exists', path);
    case 'TypeError':
    case 'InvalidCharacterError':
      return new FsError('InvalidName', path, msg);
    default:
      return new FsError('Io', path, msg ? `Could not access "${path}": ${msg}` : undefined);
  }
}
