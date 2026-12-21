// F-7 conflict resolution: one resolver per operation, so "Apply to all" carries across all its items.
import { FsError } from '../providers/errors';
import type { ConflictChoice, ConflictOpts, EntryKind, Loc } from '../providers/types';

export interface ConflictQuestion {
  src: Loc;
  dest: Loc;
  kind: EntryKind;
}

/** Shows the dialog; null means Cancel (the whole operation is cancelled and rolled back). */
export type AskConflict = (
  q: ConflictQuestion,
) => Promise<{ choice: ConflictChoice; applyToAll: boolean } | null>;

export function conflictResolver(ask: AskConflict): ConflictOpts['onConflict'] {
  let remembered: ConflictChoice | null = null;
  return async (c) => {
    if (remembered) return { choice: remembered, applyToAll: true };
    const r = await ask(c);
    if (!r) throw new FsError('Aborted', c.dest.path);
    if (r.applyToAll) remembered = r.choice;
    return r;
  };
}
