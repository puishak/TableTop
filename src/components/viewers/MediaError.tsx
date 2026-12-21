// Codec / format error with "Save a copy" (spec §7.2, §9.4).
import { SaveCopyButton } from './SaveCopyButton';
import type { Loc } from '../../providers/types';

export function MediaError({ loc }: { loc: Loc }) {
  return (
    <div class="viewer-message" role="alert" data-testid="codec-error">
      <p>This format/codec isn't supported by Chrome on this machine.</p>
      <SaveCopyButton loc={loc} />
    </div>
  );
}
