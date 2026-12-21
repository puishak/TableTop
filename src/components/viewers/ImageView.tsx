// Images (spec §7.2): always through <img>, SVG included (never inlined).
import { useState } from 'preact/hooks';
import { useObjectUrl } from './useObjectUrl';

export function ImageView({ file }: { file: File }) {
  const url = useObjectUrl(file);
  const [broken, setBroken] = useState(false);
  if (broken) {
    return (
      <div class="viewer-message" role="alert" data-testid="image-error">
        This image can't be displayed.
      </div>
    );
  }
  return (
    <div class="image-view">
      {url && (
        <img src={url} alt={file.name} data-testid="image-view" onError={() => setBroken(true)} />
      )}
    </div>
  );
}
