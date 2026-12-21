# TableTop: notes for Claude

MV3 Chrome extension: a local file browser. The spec is [docs/requirements.md](docs/requirements.md). Do not change the spec silently: ask first, then log the change in its §15 Change log.

## Commands
Node is in `C:\Program Files\nodejs`. If `node` isn't found, prepend that folder to PATH (Bash: `export PATH="/c/Program Files/nodejs:$PATH"`).

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server at http://localhost:5173/app.html. `chrome.*` APIs are missing there, so `src/lib/chromeApi.ts` falls back to localStorage and window.open. Use the dev-only "Add demo root (OPFS)" button. |
| `npm run build` | Builds to `dist/` (load unpacked from there), then checks the bundle budget (`scripts/check-bundle-size.mjs`). |
| `npm run typecheck` | `tsc` (strict, `noUncheckedIndexedAccess`). |
| `npm run lint` | ESLint plus `prettier --check`. `npm run format` fixes both. |
| `npm run test` | Vitest unit tests (`tests/unit`), Node environment with `fake-indexeddb`. |
| `npm run test:contract` | Playwright: runs the provider contract suite against `FsAccessProvider` on an OPFS root, on the harness page (`vite build --mode harness`, served on localhost). |
| `npm run test:e2e` | Builds, then runs Playwright against the unpacked extension in Playwright's Chromium (`tests/e2e`). |
| `npm run check` | The milestone gate: typecheck, lint, test, test:contract, build. |
| `npm run zip` | Builds and packages `tabletop-<version>.zip`. |

Run `npx playwright install chromium` once after a fresh clone. Branded Chrome no longer accepts `--load-extension`, so E2E needs Playwright's Chromium.

## Architecture rules (non-negotiable)
1. **All file access goes through the `FileSystemProvider` interface (spec §2.3).** Only `src/providers/**` may use File System Access or OPFS APIs: `showDirectoryPicker`, `showSaveFilePicker`, `FileSystemHandle` types, `getFileHandle`, `createWritable`, `removeEntry`, `queryPermission`, `requestPermission`, `navigator.storage.getDirectory`, `getAsFileSystemHandle`. UI, ops, media and markdown code import the interface only. ESLint enforces this (`no-restricted-syntax` / `no-restricted-globals` in `eslint.config.js`). Don't disable that rule; add a provider method instead. The UI decides which actions to show from `capabilities()`.
2. **Copy/move never deletes a source before the copy has fully succeeded (spec §6 F-14).** Move = copy, then verify, then delete the source. On failure or cancel, remove the partial target: `writable.abort()` for files, and roll back directories the operation created. The source stays untouched. A folder-on-folder "Replace" is a **merge**; never delete the existing destination first. Every copy/move change needs a failure-injection test (throw mid-copy → no partial target, source intact).
3. The service worker (`src/background`) only opens or focuses `app.html`. It never touches files.
4. "Open in new tab/window" always goes through `viewer.html?root=…&path=…`, never through `blob:` URLs created in the explorer tab.

## Other constraints
- No network requests, remote code, `eval`, or remote fonts or images. MV3 default CSP. Manifest permissions: `storage` only (`unlimitedStorage` only if the thumbnail cache needs it).
- All rendered HTML goes through DOMPurify. SVG is shown only via `<img>`. HTML files are shown as source.
- Bundle budget: initial `app.html` JS ≤ 150 KB gzipped. Lazy-load (dynamic `import()`) CodeMirror, highlight.js, pdf.js, markdown-it and DOMPurify.
- Dependencies: only those in spec §3 plus the approved dev tooling already in `package.json`. Ask before adding anything else, including `@types/*`.
- Dev-only code (the OPFS demo root and seeder) sits behind `import.meta.env.DEV` so production builds drop it.
- Paths are POSIX-style and relative to a root; the root is `""`.

## Workflow
- Work on one milestone (spec §12) at a time. After each one: run `npm run check`, fix any failures, check every "Done when" item and report pass / fail / manual-only, then commit as `Mn: <summary>` and stop for review.
- Write provider contract tests (`tests/contract/provider.contract.ts`) before provider code. Run them against `MemoryProvider` (Vitest) and `FsAccessProvider` on OPFS (`test:contract`).
