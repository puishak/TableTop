import { useState } from 'preact/hooks';
import { useObjectUrl } from './useObjectUrl';
import { MediaError } from './MediaError';
import type { Loc } from '../../providers/types';

export function AudioView({ file, loc }: { file: File; loc: Loc }) {
  const url = useObjectUrl(file);
  const [failed, setFailed] = useState(false);
  if (failed) return <MediaError loc={loc} />;
  return (
    <div class="media-view audio">
      <div class="audio-name">🎵 {file.name}</div>
      {url && (
        <audio
          src={url}
          controls
          preload="metadata"
          data-testid="audio-view"
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}
