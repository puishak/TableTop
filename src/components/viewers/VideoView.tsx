// Video (spec §7.2): <video controls>; unsupported codecs show an error instead of a blank player.
import { useState } from 'preact/hooks';
import { useObjectUrl } from './useObjectUrl';
import { MediaError } from './MediaError';
import { mimeOf } from '../../media/types';
import type { Loc } from '../../providers/types';

export function canPlay(
  name: string,
  el: HTMLMediaElement = document.createElement('video'),
): boolean {
  const mime = mimeOf(name);
  // Unknown mime (e.g. mkv) → let the element try; the error event catches failures.
  return !mime || el.canPlayType(mime) !== '';
}

export function VideoView({
  file,
  loc,
  autoPlay = false,
}: {
  file: File;
  loc: Loc;
  autoPlay?: boolean;
}) {
  const url = useObjectUrl(file);
  const [failed, setFailed] = useState(() => !canPlay(file.name));
  if (failed) return <MediaError loc={loc} />;
  return (
    <div class="media-view">
      {url && (
        <video
          src={url}
          controls
          autoPlay={autoPlay}
          preload="metadata"
          data-testid="video-view"
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}
