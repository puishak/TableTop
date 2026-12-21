// Unsupported type (spec §7.1): info panel with Save a copy and "Open as text" (warns for binary).
import { useEffect, useState } from 'preact/hooks';
import type { Entry, Loc } from '../../providers/types';
import { formatDate, formatSize, typeLabel } from '../../lib/format';
import { looksBinary } from '../../media/textLimits';
import { SaveCopyButton } from './SaveCopyButton';

export function UnsupportedView({
  file,
  entry,
  loc,
  onOpenAsText,
}: {
  file: File;
  entry: Entry;
  loc: Loc;
  onOpenAsText: () => void;
}) {
  const [binary, setBinary] = useState<boolean | null>(null);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    void looksBinary(file).then(setBinary);
  }, [file]);
  return (
    <div class="info-panel" data-testid="unsupported-view">
      <h2>{entry.name}</h2>
      <dl>
        <dt>Size</dt>
        <dd>{formatSize(entry.size)}</dd>
        <dt>Type</dt>
        <dd>{typeLabel(entry.name, entry.kind)}</dd>
        <dt>Modified</dt>
        <dd>{formatDate(entry.lastModified)}</dd>
      </dl>
      <p class="muted">TableTop can't preview this type of file.</p>
      <div class="actions">
        <SaveCopyButton loc={loc} />
        <button
          data-testid="open-as-text"
          onClick={() => (binary && !confirming ? setConfirming(true) : onOpenAsText())}
        >
          Open as text
        </button>
      </div>
      {confirming && (
        <div class="notice warn" role="alert" data-testid="binary-warning">
          This looks like a binary file; it may show as garbage.{' '}
          <button onClick={onOpenAsText} data-testid="open-anyway">
            Open anyway
          </button>{' '}
          <button onClick={() => setConfirming(false)}>Cancel</button>
        </div>
      )}
    </div>
  );
}
