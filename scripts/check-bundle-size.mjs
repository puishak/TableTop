// Fails the build if the JS that app.html loads up front exceeds the gzipped budget (§3: 150 KB).
// "Initial" = <script type=module> entries + <link rel=modulepreload> in dist/app.html, plus their
// static imports. Dynamic import() chunks are lazy and not counted.
import { readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, dirname, posix } from 'node:path';

const DIST = 'dist';
const BUDGET_KB = 150;

function initialJs(htmlFile) {
  const html = readFileSync(join(DIST, htmlFile), 'utf8');
  const refs = [
    ...html.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g),
    ...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g),
  ].map((m) => m[1].replace(/^\//, ''));
  const seen = new Set();
  const queue = [...refs];
  while (queue.length) {
    const f = queue.shift();
    if (seen.has(f) || !existsSync(join(DIST, f))) continue;
    seen.add(f);
    const src = readFileSync(join(DIST, f), 'utf8');
    // static imports only: `import ... from "./x.js"` / `import "./x.js"` (not `import(`)
    for (const m of src.matchAll(
      /(?:^|[;\s}])import\s*(?:[^'"()]*?from\s*)?["']([^"']+\.js)["']/g,
    )) {
      const spec = m[1];
      if (spec.startsWith('.') || spec.startsWith('/')) {
        queue.push(spec.startsWith('/') ? spec.slice(1) : posix.join(dirname(f), spec));
      }
    }
  }
  return [...seen];
}

let failed = false;
for (const page of ['app.html', 'viewer.html']) {
  const files = initialJs(page);
  const gz = files.reduce((n, f) => n + gzipSync(readFileSync(join(DIST, f))).length, 0);
  const kb = gz / 1024;
  const over = page === 'app.html' && kb > BUDGET_KB;
  if (over) failed = true;
  console.log(
    `${page}: initial JS ${kb.toFixed(1)} KB gzipped (${files.length} file(s))` +
      (page === 'app.html' ? ` / budget ${BUDGET_KB} KB ${over ? 'FAIL' : 'ok'}` : ''),
  );
}
if (failed) process.exit(1);
