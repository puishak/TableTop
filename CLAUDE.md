# TableTop: notes for Claude

MV3 Chrome extension: a local file browser.

## Project docs
- [docs/requirements.md](docs/requirements.md): the spec. Do not change it silently: ask first, then log the change in its §15 Change log.
- [docs/plan.md](docs/plan.md): how each milestone is built (files, order of work, key types, contract-test design) and the standing decisions. Follow it.
- [docs/progress.md](docs/progress.md): where the work stands (created in M1). **When starting or resuming, read it first**, after `git log --oneline`.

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

## Standing decisions (details in docs/plan.md)
- New folder is Alt+N (Chrome reserves Ctrl+Shift+N).
- A folder-on-folder "Replace" merges.
- F-2's inline rename and M-9's Delete/F2 are deferred to M5.
- The list virtualizer is custom (no `@tanstack`).
- markdown-it and DOMPurify are lazy-loaded as well.
- `pdfjs-dist` only if Chrome's built-in PDF viewer fails in viewer.html.
- `FsAccessProvider` rejects `delete({permanent:false})`; the app trash lives in `src/ops/trash.ts`.

## Workflow
- Work on one milestone (spec §12) at a time, in the order in docs/plan.md. Unless the user says otherwise, stop for review after each milestone.
- Write provider contract tests (`tests/contract/provider.contract.ts`) before provider code. Run them against `MemoryProvider` (Vitest) and `FsAccessProvider` on OPFS (`test:contract`).
- Tests for every milestone: unit tests for new pure modules; contract tests for provider changes; Playwright E2E specs for the milestone's features (built extension, OPFS demo root, assert no console errors); and a dev-server check with no console errors. Stop any server you start, by its PID. Never skip, delete or weaken a test to get green.
- Milestone gate: `npm run check`, then `npm run test:e2e`. Both must pass, including earlier milestones' tests. Never commit with a red gate.
- Before committing, review your own diff against the architecture rules above.
- Commit as `Mn: <summary>`, ending with the Co-Authored-By trailer.

## docs/progress.md conventions
Keep these sections and update them in place:
- **Status:** current milestone and step; what's done, in progress or next. Update it after every step.
- **Next action:** one or two lines, precise enough to resume from cold.
- **Decision log:** dated, one line per choice made where the spec or plan was silent, and why. If a choice changes spec behaviour, also add a row to the spec's §15 marked "agent decision, pending review".
- **Known issues:** what's failing or incomplete, the evidence (test name, error), what was tried, and the plan.
- **Milestone reports:** one section per milestone. Each "Done when" criterion is **PASS**, **FAIL**, **DEFERRED** or **MANUAL-ONLY**, naming the test that proves it, plus test counts (unit, contract per provider, E2E), bundle size and deviations.
- **Manual checks for the user:** a running checklist. Real-Chrome, real-folder checks (B-2's "Allow on every visit", picker behaviour, HEVC/H.264, OS drag-in, mid-range-laptop perf) are always MANUAL-ONLY, never PASS.
