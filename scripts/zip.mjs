// Packages dist/ into tabletop-<version>.zip for release (load-unpacked equivalent).
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { zipSync } from 'fflate';

const manifest = JSON.parse(readFileSync('dist/manifest.json', 'utf8'));
const files = {};
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else files[relative('dist', p).split('\\').join('/')] = readFileSync(p);
  }
})('dist');
const out = `tabletop-${manifest.version}.zip`;
writeFileSync(out, zipSync(files, { level: 9 }));
console.log(`${out}: ${Object.keys(files).length} files`);
