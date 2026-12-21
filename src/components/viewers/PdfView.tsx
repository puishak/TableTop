// PDF (spec §3, §2.2 exception): Chrome's built-in viewer, through a blob URL this page creates itself.
import { useMemo } from 'preact/hooks';
import { useObjectUrl } from './useObjectUrl';

export function PdfView({ file }: { file: File }) {
  const pdf = useMemo(
    () => (file.type === 'application/pdf' ? file : new Blob([file], { type: 'application/pdf' })),
    [file],
  );
  const url = useObjectUrl(pdf);
  return (
    <div class="pdf-view">
      {url && <iframe src={url} title={file.name} data-testid="pdf-view" />}
    </div>
  );
}
