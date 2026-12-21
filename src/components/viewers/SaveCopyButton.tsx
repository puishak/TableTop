import { useState } from 'preact/hooks';
import type { Loc } from '../../providers/types';
import { provider } from '../../app/services';
import { canSaveCopy, saveCopy } from '../../providers/saveCopy';

export function SaveCopyButton({ loc }: { loc: Loc }) {
  const [msg, setMsg] = useState<string | null>(null);
  if (!canSaveCopy()) return null;
  return (
    <span>
      <button
        data-testid="save-copy"
        onClick={() => {
          setMsg(null);
          saveCopy(provider, loc.rootId, loc.path)
            .then((ok) => ok && setMsg('Saved.'))
            .catch((e: unknown) => setMsg(e instanceof Error ? e.message : String(e)));
        }}
      >
        Save a copy…
      </button>
      {msg && <span class="muted"> {msg}</span>}
    </span>
  );
}
