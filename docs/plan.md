# TableTop implementation plan (M0–M7)

How each milestone in [requirements.md](requirements.md) §12 gets built. The spec defines *what* to build; this file defines *how*. Current progress is in [progress.md](progress.md) (created in M1).

## Status
- **M0 (scaffold):** done, commit `f630f02`.
- **M1–M7:** not started. See progress.md once it exists.

## Standing decisions (approved 2026-12-20)
Spec changes are logged in requirements.md §15. Implementation choices that don't change the spec are listed here.
1. New folder shortcut is **Alt+N**, because Chrome reserves Ctrl+Shift+N.
2. F-2's inline-rename step and M-9's Delete/F2 in the lightbox are **deferred to M5**. M3/M4 reports mark them DEFERRED; M5 builds and verifies them.
3. OPFS contract tests run **inside Playwright** on a harness page, not with @vitest/browser.
4. A folder clashing with a folder: "Replace" means **merge**. Copy into the existing folder, and resolve clashes inside it per file, honoring "Apply to all".
5. §2.3 types are final as written in the spec. `delete({permanent:false})` is rejected by `FsAccessProvider`; the app trash lives in `src/ops/trash.ts`.
6. The list virtualizer is **custom**, not `@tanstack/virtual-core`.
7. markdown-it and DOMPurify are **lazy-loaded** too, not only CodeMirror, highlight.js and pdf.js, to protect the 150 KB budget.
8. `pdfjs-dist` is added only if Chrome's built-in PDF viewer fails inside viewer.html.
9. "CI scripts pass" means the local npm scripts. There's no GitHub Actions unless asked.
10. The trash folder keeps the spec's name, `.local-explorer-trash`.

## Key types (`src/providers/types.ts`)
These follow spec §2.3. Add an error type:
```ts
class FsError extends Error {
  code: 'NotFound' | 'Exists' | 'NotAllowed' | 'InvalidName' | 'Aborted' | 'TypeMismatch' | 'Unsupported' | 'Io';
  path: string;
}
```
Providers throw `FsError`. UI and ops code switch on `code`, never on DOMException names.

## Provider contract tests
- `tests/contract/provider.contract.ts` exports `defineProviderContract(t: { describe, it, expect, beforeEach }, makeEnv)`. It doesn't depend on any test framework. It covers list, stat, read, write, mkdir, rename, copy, move and delete; cross-root copy/move; conflict callbacks including merge; abort; and failure injection (throw mid-copy → no partial target, source intact).
- **Write it before `FsAccessProvider`.**
- Vitest (`tests/unit/memoryProvider.contract.test.ts`) passes Vitest's API and `MemoryProvider`.
- OPFS run: `tests/contract/miniRunner.ts` is a minimal describe/it/expect. `tests/harness/contract.html` and `harness.ts` run the suite against `FsAccessProvider` on fresh OPFS subfolders, twice: once with native `move()` and once with the fallback forced. Results go on `window.__contractResults`. Build with `vite build --mode harness` (output `dist-harness/`; `vite.config.ts` already handles this mode) and serve with `vite preview --mode harness` on port 4173. `tests/e2e/contract.opfs.spec.ts` emits one Playwright test per contract case.
- `npm run test:contract` builds and serves the harness, then runs that spec. Remove `--pass-with-no-tests` from the script in M1.

## Files and order of work

### M0 Scaffold (done)
Vite multi-page build (`app.html`, `viewer.html`, `background.js`), MV3 manifest (`storage` only), and a service worker that opens or focuses the app via `runtime.getContexts`. `src/lib/chromeApi.ts` provides dev-server fallbacks. Also: ESLint with the provider-only file-access rule, Prettier, Vitest, Playwright (`tests/e2e/support/extension.ts` loads `dist/`), `scripts/check-bundle-size.mjs`, `scripts/zip.mjs`.

### M1 Browsing + providers
1. `src/lib/`: `paths.ts`, `naturalSort.ts` (`Intl.Collator`, numeric, case-insensitive), `names.ts` (validation, including Windows reserved names), `conflictNames.ts` ("(2)", "(copy)"). Unit tests for each.
2. `src/providers/`: `types.ts`, `errors.ts`.
3. The contract suite (see above).
4. `MemoryProvider.ts`, with the contract green in Vitest.
5. The OPFS harness and its Playwright spec. Then `FsAccessProvider.ts`: feature-detect `move()`/`remove()`, stream copies with `file.stream().pipeTo(writable)`, call `writable.abort()` on failure. Also `rootStore.ts` (idb-keyval) and `opfsRoot.ts` (dev/test helper). The contract must be green on OPFS.
6. `NativeHostProvider.ts`: a stub with TODO comments only.
7. `src/state/`: `location.ts`, `selection.ts`, `settings.ts`, `history.ts`, and the hash router (B-13).
8. `src/components/`: `Sidebar` (roots, lock icon and Reconnect, add and remove), `Toolbar`, `Breadcrumb`, `FilterBox`, `FileList` (custom virtual windowing, ARIA grid), status bar, keyboard handling (B-6 to B-8, Ctrl+H).
9. `src/dev/seed.ts` and the "Add demo root (OPFS)" button behind `import.meta.env.DEV`. It seeds the §10.2 fixture tree: nested folders, 50 images, mp4 and webm videos, md files with relative images and links, a PDF, and a 10k-entry folder.

### M2 Open/view
`src/media/types.ts` (extension → category). viewer.html resolves its root from IndexedDB. `src/components/viewers/`: `ImageView`, `VideoView`, `AudioView`, `PdfView`, `TextView`, `UnsupportedView`. Plus codec-error handling, text size limits (over 5 MB opens read-only; over 50 MB shows only the first 1 MB), lazy highlight.js (`src/lib/highlight.ts`, about 20 languages), and `openInTab`/`openInWindow` via `src/lib/chromeApi.ts`.

### M3 Lightbox
`src/media/sequence.ts`: the images and videos in the folder, in the current sort order and filter. `src/components/Lightbox/`: navigation, zoom/pan/rotate, video rules, preloading via `img.decode()`, and object URLs kept within ±2 of the current item (revoke the rest). Shared with viewer.html (M-10). M-9 here covers I, F, Ctrl+Enter and Esc; Delete and F2 wait for M5.

### M4 Markdown + text editing
`src/markdown/`, all lazy: `md.ts`, `sanitize.ts`, `resolve.ts`, `frontmatter.ts`, `outline.ts`. `src/components/MarkdownView` and `Editor` (lazy CodeMirror). Read, Edit and Split modes with scroll sync; dirty state, save and `beforeunload`; external-change check. F-2: create "Untitled.md" (de-duplicated) and open the editor; the inline-rename step waits for M5.

### M5 File operations
`src/ops/`: `queue.ts`, `copyMove.ts`, `trash.ts`, `conflicts.ts`, `clipboard.ts`. Conflict and Confirm dialogs, toasts with undo, inline rename, internal and OS drag-and-drop, duplicate, save-a-copy (picker code lives in a provider helper), copy path. Failure-injection tests use a provider wrapper that throws after N bytes. Folder conflicts merge. New folder is on Alt+N. This milestone also finishes the deferred F-2 inline rename and M-9 Delete/F2.

### M6 Polish features
Grid view and a thumbnail service (`src/media/thumbs.ts`: at most 4 at a time, `createImageBitmap` with resize, LRU cache). Filmstrip (M-8; video frame at about 1 s). Favorites, Properties (folder size computed on demand, cancellable), preview pane, settings panel, the `?` help overlay, and the theme toggle.

### M7 Hardening
Performance checks (1k and 10k listings, long tasks), an accessibility pass (roles, focus rings, reduced motion), the full §10.2 E2E suite, README with the §9.4 platform notes, and `npm run zip`.

## Notes and known limits
- The dev server page has no `chrome.*` APIs, so `chromeApi.ts` falls back to other methods there. FS Access permission persistence also differs between `localhost` and `chrome-extension://`, so B-2 has to be verified in the unpacked extension.
- Only a person can check these, so they're always MANUAL-ONLY: B-2's "Allow on every visit" after a restart, real picker behaviour, HEVC versus H.264 playback, drag-in from Explorer or Nautilus, and performance on a mid-range laptop.
- `FileSystemFileHandle.move()` and `handle.remove()` on non-OPFS handles, and `FileSystemObserver`, vary by Chrome version. Always feature-detect them and keep a fallback. The contract runs both code paths.
- Ctrl+Alt+N is AltGr on some Windows keyboard layouts. It stays, and the same action is also in the menu.
- Playwright can't click the browser toolbar. E2E tests trigger the action through `globalThis.__openOrFocusApp` in the service worker.
- `npm audit` reports moderate issues in `@preact/preset-vite`'s prerender plugin. Prerendering is turned off and the plugin is build-time only, so this is accepted.
