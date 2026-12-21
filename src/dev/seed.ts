// Dev/E2E-only: seeds the §10.2 fixture tree into an OPFS demo root. Never part of production builds
// (callers sit behind `import.meta.env.DEV || MODE === 'e2e'`; scripts/check-bundle-size.mjs checks the marker).
import type { FsAccessProvider } from '../providers/FsAccessProvider';
import { addOpfsRoot } from '../providers/opfsRoot';
import type { RootInfo } from '../providers/types';

export const SEED_MARKER = 'tabletop-demo-seed-v1';

export interface SeedOptions {
  /** Seed the 10k-entry folder (default true). */
  large?: boolean;
  /** OPFS folder name (default "demo"). */
  folder?: string;
  name?: string;
}

const COLORS = [
  '#e4572e',
  '#29335c',
  '#f3a712',
  '#a8c686',
  '#669bbc',
  '#8e7dbe',
  '#2a9d8f',
  '#e76f51',
];

async function image(n: number, type: string, w = 320, h = 240): Promise<Blob> {
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d')!;
  g.fillStyle = COLORS[n % COLORS.length]!;
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff';
  g.font = `bold ${Math.round(h / 3)}px sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), w / 2, h / 2);
  return c.convertToBlob({ type, quality: 0.8 });
}

/** Records a short canvas animation. Resolves null if MediaRecorder can't produce `mime`. */
async function recordVideo(mime: string, ms: number, label: string): Promise<Blob | null> {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported(mime)) return null;
  let best: { blob: Blob; secs: number } | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const blob = await recordOnce(mime, ms, label);
    if (blob.size <= 1024) continue; // a bare container header means no frames were encoded
    // Under CPU load the encoder drops frames and the clip comes out short: check the real length.
    const secs = await playableSeconds(blob);
    if (secs >= (ms / 1000) * 0.8) return blob;
    if (!best || secs > best.secs) best = { blob, secs };
  }
  return best?.blob ?? null;
}

/** Real duration of a recorded clip (MediaRecorder webm reports Infinity until seeked to the end). */
function playableSeconds(blob: Blob): Promise<number> {
  const url = URL.createObjectURL(blob);
  const v = document.createElement('video');
  v.muted = true;
  v.preload = 'metadata';
  return new Promise<number>((resolve) => {
    const finish = (d: number) => {
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(d) ? d : 0);
    };
    v.onerror = () => finish(0);
    v.onloadedmetadata = () => {
      if (Number.isFinite(v.duration)) return finish(v.duration);
      v.ontimeupdate = () => {
        v.ontimeupdate = null;
        finish(v.duration);
      };
      v.currentTime = 1e9;
    };
    v.src = url;
  });
}

async function recordOnce(mime: string, ms: number, label: string): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 240;
  const g = canvas.getContext('2d')!;
  const draw = (t: number) => {
    g.fillStyle = '#123';
    g.fillRect(0, 0, 320, 240);
    g.fillStyle = '#f3a712';
    g.fillRect((t / 5) % 280, 100, 40, 40);
    g.fillStyle = '#fff';
    g.font = '28px sans-serif';
    g.fillText(label, 10, 40);
  };
  draw(0);
  // captureStream(0) + requestFrame(): frames are pushed explicitly, so none are missed.
  const stream = canvas.captureStream(0);
  const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
  const rec = new MediaRecorder(stream, { mimeType: mime });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  const done = new Promise<void>((r) => (rec.onstop = () => r()));
  rec.start();
  const t0 = performance.now();
  while (performance.now() - t0 < ms) {
    draw(performance.now() - t0);
    track.requestFrame?.();
    await new Promise((r) => setTimeout(r, 40));
  }
  rec.stop();
  await done;
  track.stop();
  return new Blob(chunks, { type: mime.split(';')[0] });
}

/** A minimal valid one-page PDF with correct xref offsets. */
export function minimalPdf(text: string): Blob {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const stream = `BT /F1 18 Tf 30 100 Td (${text}) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([out], { type: 'application/pdf' });
}

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) await fn(items[i++]!);
    }),
  );
}

export async function seedDemo(p: FsAccessProvider, opts: SeedOptions = {}): Promise<RootInfo> {
  const root = await addOpfsRoot(p, opts.folder ?? 'demo', opts.name ?? 'Demo (OPFS)', true);
  const id = root.id;
  const mk = (path: string) => p.createDirectory(id, path);
  const put = (path: string, data: Blob | string) =>
    p.writeFile(id, path, data, { overwrite: true });

  for (const d of [
    'photos',
    'photos/2024',
    'photos/2024/trip',
    'notes',
    'notes/img',
    'notes/sub',
    'docs',
    'media',
    'empty',
  ]) {
    await mk(d);
  }

  // 50 images, numbered for natural sort (img1 … img50), mixed formats.
  const types = ['image/png', 'image/jpeg', 'image/webp'];
  const exts = ['png', 'jpg', 'webp'];
  await pool(
    Array.from({ length: 50 }, (_, i) => i + 1),
    8,
    async (n) => put(`photos/img${n}.${exts[n % 3]}`, await image(n, types[n % 3]!)),
  );
  await put('photos/2024/trip/beach.jpg', await image(99, 'image/jpeg'));
  await put(
    'photos/vector.svg',
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#2a9d8f"/><circle cx="60" cy="40" r="25" fill="#fff"/></svg>',
  );

  // Videos: webm (VP8) always plays in Chromium; mp4 is VP9-in-MP4 when MediaRecorder can make it.
  const webm =
    (await recordVideo('video/webm;codecs=vp9', 1500, 'webm')) ??
    (await recordVideo('video/webm;codecs=vp8', 1500, 'webm')) ??
    new Blob([new Uint8Array(64)], { type: 'video/webm' });
  await put('photos/img25-clip.webm', webm);
  await put('media/clip.webm', webm);
  await put('media/clip2.webm', webm);
  const mp4 = await recordVideo('video/mp4;codecs=vp9', 1500, 'mp4');
  if (mp4) await put('media/clip.mp4', mp4);
  // Never playable: exercises the codec-error path (§7.2).
  await put('media/broken.mp4', new Blob([new Uint8Array(2048).fill(7)], { type: 'video/mp4' }));
  // A tiny WAV (silence) for the audio viewer.
  await put('media/tone.wav', wav());

  // Markdown with relative images and links (§8).
  await put('notes/img/diagram.png', await image(7, 'image/png', 200, 120));
  await put(
    'notes/readme.md',
    [
      '---',
      'title: Demo notes',
      'tags: [demo, test]',
      '---',
      '# Demo notes',
      '',
      'Some **bold** text, ~~struck~~, and a [link to other](other.md).',
      '',
      '![Diagram](./img/diagram.png)',
      '',
      '![Missing](./img/missing.png)',
      '',
      '- [x] done task',
      '- [ ] open task',
      '',
      '| Col A | Col B |',
      '|---|---|',
      '| 1 | 2 |',
      '',
      '```js',
      'const answer = 42;',
      '```',
      '',
      '## Links',
      '',
      '- [Deep note](sub/deep.md)',
      '- [Photos folder](../photos/)',
      '- [External](https://example.com)',
      '- [Jump to links](#links)',
      '',
      '<script>window.__xss = 1</script>',
      '<img src="x" onerror="window.__xss = 2">',
    ].join('\n'),
  );
  await put('notes/other.md', '# Other note\n\nBack to [readme](readme.md).\n');
  await put('notes/sub/deep.md', '# Deep note\n\n![Up one](../img/diagram.png)\n');
  await put('notes/todo.txt', 'buy milk\ncall Bob\n');

  // Other types.
  await put('docs/sample.pdf', minimalPdf('Hello from TableTop'));
  await put(
    'docs/data.json',
    JSON.stringify({ name: 'TableTop', items: [1, 2, 3], nested: { ok: true } }, null, 2),
  );
  await put(
    'docs/script.ts',
    'export function greet(name: string): string {\n  return `Hello, ${name}`;\n}\n',
  );
  await put('docs/page.html', '<!doctype html><h1>Shown as source</h1><script>alert(1)</script>');
  await put('docs/unknown.xyz', new Blob([new Uint8Array([0, 1, 2, 3, 255, 254])]));
  await put('README.md', '# Demo root\n\nSeeded by the dev-only demo root button.\n');
  await put('.hidden-config', 'secret=1\n');

  if (opts.large ?? true) {
    await mk('big');
    await pool(
      Array.from({ length: 10_000 }, (_, i) => `big/file-${String(i + 1).padStart(5, '0')}.txt`),
      32,
      (path) => p.writeFile(id, path, ''),
    );
  }
  return root;
}

/** Adds the demo root from the sidebar button. Uses the full tree (with the 10k folder). */
export function addDemoRoot(p: FsAccessProvider): Promise<RootInfo> {
  return seedDemo(p, { large: true });
}

function wav(): Blob {
  const rate = 8000;
  const samples = rate; // 1 s of a quiet 440 Hz tone
  const buf = new ArrayBuffer(44 + samples);
  const v = new DataView(buf);
  const str = (o: number, s: string) =>
    [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + samples, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  str(36, 'data');
  v.setUint32(40, samples, true);
  for (let i = 0; i < samples; i++)
    v.setUint8(44 + i, 128 + Math.round(20 * Math.sin((2 * Math.PI * 440 * i) / rate)));
  return new Blob([buf], { type: 'audio/wav' });
}
