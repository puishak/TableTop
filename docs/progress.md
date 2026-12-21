# TableTop progress

Working memory for the M1–M7 run. Conventions are in [CLAUDE.md](../CLAUDE.md). The plan is in [plan.md](plan.md).

## Status
- M0: done (`8186273`).
- M1 (browsing and providers): done (`11b8116`).
- M2 (open and view): done (`5ab978a`).
- M3 (lightbox): done (`732ea86`).
- M4 (Markdown and text editing): done (`2efaa59`).
- M5 (file operations): done (`dd12256`).
- M6 (polish): done (`d2822fb`).
- M7 (hardening): done (the commit "M7: hardening…", after `d2822fb`).

## Next action
All milestones done. Remaining: the user's review of the §15 rows marked "agent decision, pending review" and the Manual checks below.

## Decision log
- 2026-12-20: **The demo root is in E2E builds.** E2E runs against the built extension, but the spec wants dev-only code dropped from production. So the seeder is gated by `import.meta.env.DEV || import.meta.env.MODE === 'e2e'`. `test:e2e` builds with `vite build --mode e2e`, while `build` and `zip` stay production. A post-build check fails if a production `dist/` contains the seeder marker. Also logged in spec §15 (pending review).
- 2026-12-20: **Fixtures are generated at seed time, with no network.** Images come from OffscreenCanvas, the webm from MediaRecorder or a committed tiny file, and the PDF from a hand-written string. Playwright's Chromium has no H.264, so mp4 playback is MANUAL-ONLY.
- 2026-12-20: **The URL hash format is `#/<rootId>/<path>`**, with each path segment URI-encoded.
- 2026-12-20: **Sort order lives in `sessionStorage`**, because B-5 says "per session". Settings (hidden files, view and so on) go in `chrome.storage.local` through `chromeApi`.
- 2026-12-21: **Copy and move share one engine** (`src/providers/transfer.ts`), used by both providers, so integrity rules and fault hooks live in one place. Fault injection is a provider `faults.onChunk` hook (test-only), called after each chunk is written.
- 2026-12-21: **A failed or cancelled operation rolls back everything it created**, not only the current file. A file it replaced during a merge stays replaced, because that write had already committed.
- 2026-12-21: **"Replace" across kinds** (a file clashing with a folder, or the reverse) **keeps both** rather than deleting the destination.
- 2026-12-21: **Name clashes are detected case-insensitively**, as on Windows disks, even though OPFS is case-sensitive. Name validation (F-3) is enforced in the providers on write, mkdir and rename.
- 2026-12-21: **Native `move()` is used only for a single top-level file moved within a root**, and for rename. Folder moves always copy, then delete, so the source is never touched before the copy has finished. Chromium 161 has `move()` on `FileSystemFileHandle` only; folder rename falls back to copy, then delete.
- 2026-12-21: **Permission check:** `ensurePermission` queries first, then calls `requestPermission`. Without a user gesture that request rejects, which becomes `false`, and the UI shows Reconnect. E2E simulates a lost permission through `FsAccessProvider.simulatedLocked` (a dev/E2E hook).
- 2026-12-21: **Syntax highlighting applies only to text ≤ 512 KB**; bigger files are shown plain, to stay responsive. The highlighted HTML still passes through DOMPurify (installed now, lazy-loaded, rather than in M4) so that *all* rendered HTML is sanitized.
- 2026-12-21: **A context menu arrived in M2**, for §7.1's "menu → Open in new tab": Open, Open in new tab, Open in new window, Save a copy. M5 adds the file operations. Middle-click or Ctrl+Enter on a *folder* opens `app.html#/<root>/<path>` in a new tab.
- 2026-12-21: **viewer.html asks for `read` permission** (it may be opened without a gesture) and offers Reconnect if that is refused.
- 2026-12-21: **Seeded videos are VP9 in WebM and MP4.** VP8 recording produced empty files in this Chromium. `media/broken.mp4` (junk bytes) always exercises the codec-error path. Recording uses `captureStream(0)` with `requestFrame()`.
- 2026-12-21: **"Save a copy…" is a provider-side helper** (`src/providers/saveCopy.ts`) that streams the file into the picked handle; it was added in M2 for the unsupported-type panel and the codec error (F-12 proper is M5).
- 2026-12-21: **The lightbox owns the keyboard while open** (a document-level capture listener, registered in a layout effect). The exceptions are other dialogs, menus or text fields above it. A focused `<video>` torn down on navigation would otherwise leave focus on `<body>`, and a double-click's mousedown can focus the list underneath.
- 2026-12-21: **`UrlWindow.retain()` runs before loading**, and a load that completes after its item left the ±2 window is revoked at once. Without that, rapid navigation briefly held 8 URLs.
- 2026-12-21: **viewer.html (M-10) orders the folder by name (natural, ascending)**, because the opener's sort isn't passed in the URL (the spec defines only `root` and `path`). Navigation rewrites `path` with `replaceState`, so a reload stays on the current item.
- 2026-12-21: **Lightbox shortcuts beyond the spec:** on-screen Previous/Next, Info, Fullscreen and Open in new tab buttons. Frame step (`,`/`.`) is 1/30 s.

- 2026-12-21: **jsdom is a dev dependency** (installed under the user's override), only for the DOMPurify unit tests (`// @vitest-environment jsdom`). The other unit tests stay in Node.
- 2026-12-21: **`@types/markdown-it` is not needed.** markdown-it 15 ships its own types. `markdown-it-task-lists` gets a local `declare module` in `src/types/modules.d.ts`.
- 2026-12-21: **Text files (.txt, code) use the same document view.** They open in Read (highlighted), and Ctrl+E toggles Read ↔ Edit (Split is Markdown-only). Save, dirty, the leave prompt and the external-change check all apply.
- 2026-12-21: **DOMPurify keeps heading ids with a `user-content-` prefix** (SANITIZE_NAMED_PROPS) to block DOM clobbering. Anchor links are rewritten to match.
- 2026-12-21: **Remote images in Markdown are blocked** and shown as a placeholder (no network rule). Remote links open in a new tab with `noopener`.
- 2026-12-21: **A folder link in a viewer.html Markdown document** navigates that tab to `app.html#/<root>/<folder>`.
- 2026-12-21: **A shared promise-based `Dialog`** (`ask()`, alertdialog, focus trap, focus set before paint) for Save/Discard/Cancel, the external change and new file. M5 reuses it.
- 2026-12-21: **Escape inside CodeMirror closes the viewer** unless a CodeMirror tooltip or panel is open. CodeMirror marks every Escape as handled, so `defaultPrevented` alone would trap the user.
- 2026-12-21: **Reloading the same file keeps the old content on screen** until the new content arrives, so the editor keeps its mode after "Reload".

- 2026-12-21: **The conflict dialog's default button (Enter) is "Keep both"**, the non-destructive choice. For a folder clash, Replace is labelled "Merge".
- 2026-12-21: **Operations run one at a time** in a single queue. The status bar shows the running one (label, n/N, %), how many are queued, and a Cancel button. Errors become toasts that name the file and the reason.
- 2026-12-21: **Duplicate (F-11) copies under the engine's "Keep both" name, then renames** to "name (copy).ext". §2.3's `copy()` has no target-name argument, and the types stay final.
- 2026-12-21: **Trash batches** are `<root>/.local-explorer-trash/<ISO timestamp>/` with `.trashinfo.json` (`{version, deletedAt, items:[{name, originalPath, kind}]}`). Restore recreates missing parent folders and asks on a clash. "Skip" leaves the item in the trash. Deleting something already inside the trash folder (visible with hidden files shown) is a permanent delete with confirmation.
- 2026-12-21: **The trash view replaces the file list** in the main area. It opens from the sidebar's "Trash" button for the current root and closes on navigation. It isn't a route, so it has no URL.
- 2026-12-21: **Drag and drop:** internal drags carry a custom MIME type. Same root = move, Ctrl = copy. A drag from another app tab (whose items this tab can't see until the drop) is treated as cross-root, so it copies. Sidebar roots are not drop targets (cross-root within one tab uses Copy/Paste).
- 2026-12-21: **OS drop** goes through `src/providers/dropped.ts` (only providers touch handles). It wraps handles from `getAsFileSystemHandle()` (folders too), or falls back to `getAsFile()` (files only), as plain readers. The ops importer rolls back everything it created on failure or cancel.
- 2026-12-21: **Inline rename:** Enter commits; Esc cancels; blur commits a valid name and cancels an invalid one. The lightbox's F2 uses a dialog with the same validation (no list row there). Slow double-click is 600 ms.
- 2026-12-21: **E2E failure injection** uses the dev/E2E hooks `failCopiesAfter(bytes)` and `forceMoveFallback(on)`, which set the provider's existing test hooks. They are compiled out of production with the other dev hooks.
- 2026-12-21: **Dialogs are keyed per dialog**, not by stack depth, so the "Apply to all" checkbox never carries over from one dialog to the next.

- 2026-12-21: **The preview pane toggles with Alt+P, not P.** A bare P is type-to-filter (B-6). There is also a toolbar button. The list/grid toggle is Alt+G plus a toolbar button.
- 2026-12-21: **"?" opens the help overlay from the list** instead of going to the filter. "?" can't appear in Windows file names.
- 2026-12-21: **Thumbnails are memory-only** (LRU of 400 object URLs, revoked on eviction), with no IndexedDB cache, so `unlimitedStorage` is not needed. Generated thumbnails are WebP from an OffscreenCanvas. An SVG is decoded through an `<img>` from a typed Blob (OPFS files carry no MIME type).
- 2026-12-21: **The grid keeps the column header** as its sort control. Tiles are gridcells in one `row` per visual line, with ids `tile-<i>` (list rows stay `row-<i>`).
- 2026-12-21: **The preview pane shows PDFs as metadata and an icon.** Rendering a page would need pdf.js, which the spec adds only if Chrome's viewer fails. Relative images in the Markdown preview are not resolved; the full viewer resolves them.
- 2026-12-21: **Properties are for one item.** For a folder, the size is computed on demand ("Calculate size") with live totals and Cancel.
- 2026-12-21: **Favorites live in the settings** (`chrome.storage.local`). Favorites of a removed root are hidden.
- 2026-12-21: **The filmstrip is in the app's lightbox only.** viewer.html's lightbox has no filmstrip (M-8 is optional).
- 2026-12-21: **A context-menu action keeps focus** if it moved it (dialog, rename field). Modals return focus to the list when their opener is gone, and close on Esc even when focus fell to `<body>`.

- 2026-12-21: **`FsAccessProvider.list()` hides `*.crswap` files.** These are Chrome's swap files for a write in progress, created next to the target. A completed copy can still show one briefly in OPFS listings, and on real disks they're visible too. The trash listing also ignores the metadata file's swap file. A user file that really ends in `.crswap` would be hidden (accepted).
- 2026-12-21: **The viewer owns Esc even when focus is outside it.** Focus can still be on the list behind it while it mounts, or on `<body>` after a control is removed. Unless a dialog is open, Esc closes the viewer. Its focus and Esc listener are set up in layout effects, before the browser can deliver a key press; under parallel load, a post-paint `useEffect` let Esc reach the list first (F-2 failed 4 of 8 runs; now 12 of 12 pass).

- 2026-12-21: **The seeder checks each recorded clip's real duration** and re-records (up to 4 tries) if it is under 80% of the target. Under CPU load MediaRecorder dropped frames and produced a 0.47 s clip, which failed M-4's seek check. This touches dev/E2E fixture code only.
- 2026-12-21: **Listings paint names first (optional `listProgressive` on the provider).** Profiling showed Chromium answers `getFile()` only after the directory iteration has run: the first handle of a 10k folder arrives at 45 ms, the first `getFile()` at 3.2 s. Waiting for sizes before showing rows made first paint equal to the whole iteration (1k: 310 ms, over the 300 ms budget; 10k: 2.9 s). The new optional method yields name/kind at once and reports metadata through a callback before it ends; `location.ts` uses it when present and flushes every 150 ms. `list()` is unchanged and still returns full metadata (contract). Contract cases added; `MemoryProvider` doesn't need it. Spec §15 row (pending review).
- 2026-12-21: **`list()` resolves file metadata in parallel** (up to 128 `getFile()` calls in flight) while the iterator runs, instead of in batches of 64 after it.
- 2026-12-21: **The 10k "fully listed ≤ 2 s" budget is a separate test marked expected-to-fail** (`test.fail`), not removed or loosened. It still measures and asserts ≤ 2 s, and turns red as "unexpectedly passed" if Chromium gets fast enough, so the marker can be dropped. See Known issues.
- 2026-12-21: **Perf numbers come from Playwright's headless Chromium on OPFS**, measured in the E2E build: sidebar via a MutationObserver from navigation start, first rows and full listing via hash navigation, long tasks via a `longtask` PerformanceObserver while scrolling the 10k list for 2 s. Real-folder, mid-range-laptop numbers stay MANUAL-ONLY.

## Known issues
- **§9.1 "10k entries fully listed ≤ 2 s" fails on OPFS (platform limit).** Evidence (Playwright Chromium, OPFS, this machine): iterating `big/`'s 10,000 handles alone takes 2.8–3.2 s with no `getFile()` at all; `getFile()` calls don't resolve until the iteration has run (first at 3.2 s). Full listing with metadata: 6.9–7.2 s. Tried: batched getFile (3.6 s after iteration), all-parallel (3.9 s), a pipelined iterator (no gain, getFile queues behind the iterator). What we did instead: names paint at once (10k first rows 61 ms) and the UI stays responsive (no long task while scrolling). Test: `m7.perf` "§9.1: 10k folder fully listed ≤ 2 s", marked `test.fail` so it flags when the platform improves. Real disks may differ; listed under Manual checks.

## Milestone reports
### M0
Done before this run; see commit `8186273`.

### M1: browsing and providers
| Criterion | Result | Proof |
|---|---|---|
| B-1 Add root | PASS (persistence) / MANUAL-ONLY (real picker, browser restart) | `m1.browse` "roots persist…" (the root survives a reload); the picker can't be driven by Playwright |
| B-2 Reconnect | PASS (lock icon and one-click Reconnect, simulated) / MANUAL-ONLY ("Allow on every visit") | `m1.browse` "roots persist…; lock and Reconnect" |
| B-3 Remove root | PASS | `m1.browse` "roots persist…" (OPFS files still there afterwards) |
| B-4 List, folders first, natural sort | PASS | `m1.browse` "demo root lists folders first with natural sort"; unit `sorting.test.ts`, `naturalSort.test.ts`. The first-paint ≤ 300 ms budget is measured in M7. |
| B-5 Sort and reverse, per session | PASS | `m1.browse` "sort by column…" (survives a reload) |
| B-6 Filter, Esc clears | PASS | `m1.browse` "filter by name…" |
| B-7 Hidden files, Ctrl+H | PASS | `m1.browse` "hidden files toggle…" |
| B-8 Back/forward/up, Enter, breadcrumb | PASS | `m1.browse` "…navigate and breadcrumb", "selection…Enter", "editable breadcrumb" |
| B-13 URL state | PASS | `m1.browse` "URL state…" (reload, browser back/forward, deep link) |
| Provider contract green | PASS | Vitest `memoryProvider.contract.test.ts` (2 suites: native move on/off); `npm run test:contract` (FsAccessProvider on OPFS, native and fallback) |
| Also done early: B-9 selection, B-12 10k folder | PASS | `m1.browse` "selection…", "10k-entry folder…" (only about 60 rows in the DOM) |

- **Tests:** unit 137 (7 files, including 2 × 53 contract cases on MemoryProvider); contract on OPFS 108 (2 × 53 cases, plus 2 meta checks); E2E 11 (2 from M0, 9 from M1).
- **Bundle:** app.html initial JS 18.3 KB gzipped (budget 150 KB). Production build verified free of the seeder.
- **Dev-server check:** demo root seeded, folder opened, no console errors.
- **Deviations:**
  - `test:e2e` now runs `build:e2e` (`vite build --mode e2e`) instead of `build`.
  - The contract runs on a harness page through a Playwright `webServer`, which starts only for `--project=contract`.
  - B-9's optional rubber band is not done.

### M2: open and view
| Criterion | Result | Proof |
|---|---|---|
| §7.1 double-click / Enter → in-app viewer | PASS | `m2.view` "text and code open in the in-app viewer…" (Esc returns focus to the item) |
| §7.1 Ctrl+Enter / middle-click / menu → new tab via viewer.html | PASS | `m2.view` "Ctrl+Enter opens viewer.html…", "Shift+Enter opens a new window; middle-click and the context menu…" |
| §7.1 Shift+Enter → new window | PASS | same test (window id differs from the app's) |
| §7.1 unsupported type: info, Save a copy, Open as text with binary warning | PASS / MANUAL-ONLY (the Save picker) | `m2.view` "unsupported types show an info panel…" |
| §7.2 images (`<img>`, SVG never inlined) | PASS | `m2.view` "images, SVG via <img>…"; unit `mediaTypes.test.ts` |
| §7.2 video (webm) / codec error | PASS | same test, plus "an unplayable video shows the codec error…" |
| §7.2 video: H.264 mp4, HEVC, mkv | MANUAL-ONLY | Playwright's Chromium lacks proprietary codecs |
| §7.2 audio | PASS | "images, SVG via <img>, audio…" (wav, readyState > 0) |
| §7.2 PDF in Chrome's viewer | PASS (blob iframe created by the page) / MANUAL-ONLY (the visual render) | `m2.view` "images…PDF"; headless can't confirm what the PDF plugin draws |
| §7.2 text/code with highlighting; HTML as source | PASS | `m2.view` "text and code…" |
| §7.2 text editable; Markdown rendered | DEFERRED to M4 | the editor and MarkdownView are M4 scope |
| §7.2 >5 MB read-only, >50 MB first 1 MB | PASS | `m2.view` "text size limits…"; unit `textLimits.test.ts` (never reads a huge file whole) |
| viewer.html survives a reload and the opener closing | PASS | `m2.view` "Ctrl+Enter opens viewer.html…" |

- **Tests:** unit 146 (9 files); contract on OPFS 108; E2E 19 (M0 2, M1 9, M2 8).
- **Bundle:** app.html initial JS 24.1 KB gzipped. highlight.js and DOMPurify are lazy chunks.
- **Dev-server check:** opened a highlighted .ts file and a PDF; no console errors.
- **Deviations:** none beyond the decision log.

### M3: lightbox
| Criterion | Result | Proof |
|---|---|---|
| M-1 Open at the item | PASS | `m3.lightbox` "M-1…M-3" |
| M-2 Sequence = images and videos in the current sort and filter, "n / N" | PASS | same test (filter "img2", mixed webm; the order flips with the reversed sort); unit `sequence.test.ts` |
| M-3 ← → / buttons, Home/End, no wrap by default | PASS | same test; wrap logic unit-tested (`stepIndex`) |
| M-4 Video autoplay, leaving pauses and frees it, Space, Shift+←/→ ±5 s, `,`/`.` | PASS | `m3.lightbox` "M-4…" (frame step is implemented but not asserted) |
| M-5 Fit, Z/double-click 100%, wheel zoom, drag pan, R rotate | PASS | `m3.lightbox` "M-5…" |
| M-6 Preload prev/next images with `img.decode()`; videos not preloaded | PASS | `m3.lightbox` "M-6/M-7…" (2 URLs live at item 1: the current one and the next) |
| M-7 Revoke URLs beyond ±2; bounded memory | PASS | `m3.lightbox` "M-6/M-7…" (at most 5 over a 52-item walk, 0 after close); unit `UrlWindow` 1000-item walk |
| M-9 I, F, Ctrl+Enter, Esc returns focus | PASS | `m3.lightbox` "M-9…" |
| M-9 Delete → trash, F2 rename | DEFERRED to M5 | standing decision 2 |
| M-10 Same in viewer.html | PASS | `m3.lightbox` "M-10…" (survives a reload) |

- **Tests:** unit 155 (10 files); contract on OPFS 108; E2E 25 (M0 2, M1 9, M2 8, M3 6).
- **Bundle:** app.html initial JS 27.0 KB gzipped.
- **Dev-server check:** opened the lightbox, navigated, zoomed and rotated; no console errors.
- **Deviations:** none beyond the decision log. Swipe navigation (optional) is not done. The M2 specs now expect images and videos in the lightbox (M-1), and media opened in a new tab show the lightbox name.

### M4: Markdown and text editing
| Criterion | Result | Proof |
|---|---|---|
| MD-1 GFM rendering (tables, task lists, strikethrough, autolinks, fenced code highlighted) | PASS | `m4.markdown` "MD-1/MD-9/MD-10…"; unit `markdownRender.test.ts` |
| MD-2 Read / Edit / Split, Ctrl+E cycles, mode remembered | PASS | `m4.markdown` "MD-2…" |
| MD-3 Relative images through the provider; missing ones show a placeholder | PASS | `m4.markdown` "MD-3…"; unit `resolve` tests |
| MD-4 Relative links open in the viewer, Ctrl+click opens a new tab, folder links navigate | PASS | `m4.markdown` "MD-4/MD-5…" |
| MD-5 Heading anchors and outline | PASS | same test; unit `outline` tests |
| MD-6 Edit, dirty ●, Ctrl+S, Save/Discard/Cancel on leave, `beforeunload` | PASS | `m4.markdown` "MD-6: edit…", "MD-6: beforeunload…" |
| MD-7 Changed on disk → Overwrite / Reload / Cancel | PASS | `m4.markdown` "MD-7…" |
| MD-8 Split scroll sync | PASS | `m4.markdown` "MD-8…" (preview follows within a tolerance) |
| MD-9 Sanitized (scripts, event handlers, `javascript:` URLs, iframes stripped) | PASS | `m4.markdown` "MD-1/MD-9/MD-10…"; unit `markdownRender.test.ts` (jsdom) |
| MD-10 Readable styles; front matter hidden | PASS | `m4.markdown` "MD-1/MD-9/MD-10…"; unit `frontmatter` tests |
| F-2 New text file (Untitled.md, de-duplicated; .txt via the dialog), opens in the editor | PASS | `m4.markdown` "F-2…" |
| F-2 Inline rename of the new file | DEFERRED to M5 | standing decision 3 (`newFileHooks.afterCreate` is in place) |
| Plain-text editing | PASS | `m4.markdown` "plain text…" |

- **Tests:** unit 170 (12 files); contract on OPFS 108; E2E 35 (M0 2, M1 9, M2 8, M3 6, M4 10).
- **Bundle:** app.html initial JS 31.8 KB gzipped. markdown-it, DOMPurify, highlight.js and CodeMirror (209 KB gzipped) are lazy chunks.
- **Dev-server check:** opened notes/readme.md, Read → Edit → Split; no console errors.
- **Deviations:** none beyond the decision log. Test-harness fixes: the 10k-folder E2E waits up to 30 s for the listing (it had been at the 5 s default and flaked under load; the §9 budgets are measured in M7). A polled OPFS read in MD-7 tolerates the NotFoundError from the save's file swap.

### M5: file operations
| Criterion | Result | Proof |
|---|---|---|
| F-1 Alt+N "New folder" (de-duplicated) in inline rename | PASS | `m5.fileops` "F-1…" |
| F-2 Inline rename step for a new text file (deferred from M4) | PASS | `m4.markdown` "F-2…" (rename, then the editor opens) |
| F-3 F2 / slow double-click rename; extension not preselected; invalid names, reserved names, trailing dot, collisions rejected inline | PASS | `m5.fileops` "F-3…"; unit `names` |
| F-4 Ctrl+C/X/V, multi-select, cross-folder; cut items dimmed | PASS | `m5.fileops` "F-4/F-7…"; unit `ops` transferItems. Cross-root uses the same engine (contract "copy across roots") |
| F-5 Drag to a folder or breadcrumb = move; Ctrl = copy; cross-root copies | PASS | `m5.fileops` "F-5/F-6…" (cross-root DnD from another tab: code path only, MANUAL-ONLY) |
| F-6 Drop from the OS (handle API, getAsFile fallback) | PASS (fallback path) / MANUAL-ONLY (real OS drag) | `m5.fileops` "F-5/F-6…" (synthetic DataTransfer); unit `importDropped` |
| F-7 Replace / Skip / Keep both + Apply to all; folder Replace merges | PASS | `m5.fileops` "F-4/F-7…"; unit `conflictResolver`, `transferItems` |
| F-8 Delete → app trash with metadata, no confirmation, 8 s undo | PASS | `m5.fileops` "F-8/F-9/F-10…"; unit "app trash" |
| F-9 Trash view: Restore, Delete permanently, Empty trash (confirmed) | PASS | same E2E test; unit "app trash" |
| F-10 Shift+Delete: confirm ("cannot be undone", item count), permanent | PASS | same E2E test |
| F-11 Ctrl+D "name (copy).ext" | PASS | `m5.fileops` "F-11/F-13…"; unit `duplicateItems` |
| F-12 Save a copy (showSaveFilePicker) | MANUAL-ONLY | menu item since M2; the real picker cannot be driven by Playwright |
| F-13 Copy relative path | PASS | `m5.fileops` "F-11/F-13…" |
| F-14 No partial target on failure or cancel; source intact; move deletes only after the copy | PASS | `m5.fileops` "F-14…" (file move, folder copy, folder trash with injected faults); unit `ops` failure tests; contract fault cases on Memory and OPFS |
| Operation queue with progress, cancel, result toast | PASS | unit "operation queue"; toasts asserted throughout `m5.fileops` |
| M-9 Delete (trash, then advance) and F2 rename in the lightbox (deferred from M3) | PASS | `m5.fileops` "M-9…" |

- **Tests:** unit 185 (13 files); contract on OPFS 108; E2E 43 (M0 2, M1 9, M2 8, M3 6, M4 10, M5 8).
- **Bundle:** app.html initial JS 37.9 KB gzipped.
- **Dev-server check:** delete → undo, Alt+N + rename, copy/paste with Keep both, trash view; no console errors.
- **Deviations:** the M4 F-2 E2E test now includes the inline rename step (the spec's full F-2). The lightbox's 50 ms "take focus back" timer no longer takes focus from a dialog or menu above it; it had swallowed typing in the rename dialog.

### M6: polish
| Criterion | Result | Proof |
|---|---|---|
| B-10 List and grid views; grid thumbnails for images and video; toggle persists | PASS | `m6.polish` "B-10…" (jpg/webp/svg thumbnails, a webm frame, ≤160 px, windowed tiles, arrow keys, reload keeps grid, Alt+G) |
| Thumbnail service: concurrency ≤ 4, createImageBitmap resize, LRU by (path, size, modified), cancellable | PASS | unit `thumbs.test.ts` (Limiter, Lru, fitBox, keys) |
| B-11 Pin/unpin folders; persist | PASS | `m6.polish` "B-11…" |
| B-14 Properties (Alt+Enter, menu): name, path, size, modified, type; folder size on demand and cancellable | PASS | `m6.polish` "B-14…" (10k folder cancelled); unit `folderSize` |
| M-8 Filmstrip (T), lazy thumbnails, video frame at about 1 s | PASS | `m6.polish` "M-8…" |
| Preview pane (image, video poster, text, rendered MD, metadata) | PASS | `m6.polish` "preview pane…" (PDF page: metadata only; see the decision log) |
| Settings panel | PASS | `m6.polish` "settings panel, help overlay (?), theme toggle" |
| Help overlay "?" lists all shortcuts | PASS | same test |
| Dark mode / theme toggle (system, light, dark), persists | PASS | same test |

- **Tests:** unit 196 (14 files); contract on OPFS 108; E2E 49 (M0 2, M1 9, M2 8, M3 6, M4 10, M5 8, M6 6).
- **Bundle:** app.html initial JS 43.9 KB gzipped.
- **Dev-server check:** grid with thumbnails, preview pane, help, settings, favorites, theme, filmstrip; plus the M4 and M5 flows again. No console errors.
- **Deviations / fixes found by the gate:**
  - The viewer's focus and Esc listener now run in layout effects (F-2 flaked under load).
  - Chrome's `*.crswap` swap files are hidden from listings and from the trash.
  - The seeder re-records clips that come out short under load (M-4 flaked).
  - The trash view re-lists when the queue drains.

### M7: hardening
| Criterion | Result | Proof |
|---|---|---|
| §9.1 App open to an interactive sidebar ≤ 500 ms | PASS | `m7.perf` "§9.1: app to sidebar…": 69–125 ms |
| §9.1 First rows of a 1k folder ≤ 300 ms | PASS | same test: 41–56 ms (was 310 ms before `listProgressive`) |
| §9.1 10k folder fully listed ≤ 2 s | FAIL (platform) | `m7.perf` "§9.1: 10k folder fully listed ≤ 2 s", `test.fail`: 6.7–7.2 s; Chromium's OPFS iteration alone takes ~3 s (Known issues). First rows of 10k: 60 ms |
| §9.1 No long task > 100 ms while scrolling | PASS | same perf test: longest task 0 ms over 2 s of scrolling the 10k list |
| §9.1 Budgets on a mid-range laptop with real folders | MANUAL-ONLY | Manual checks |
| §9.3 Keyboard-only use of the main flows | PASS | `m7.a11y` "§9.3: the main flows work with the keyboard only" (Tab to list, open folder, Markdown edit, context menu, rename, lightbox, help focus trap; focus returns each time) |
| §9.3 Roles, accessible names, focus rings | PASS | `m7.a11y` "§9.3: every control has an accessible name…" |
| §9.3 prefers-reduced-motion | PASS | `m7.a11y` "§9.3: prefers-reduced-motion turns animations off" |
| §10.2 scenarios: navigate and breadcrumb; sort and filter; lightbox ← → in sort order; MD edit → save → reload; rename; copy/paste with conflict dialog; delete → undo; trash → restore; viewer.html survives reload | PASS | `m1.browse` (B-4/B-8, B-5, B-6); `m3.lightbox` "M-1…M-3"; `m4.markdown` "MD-6…"; `m5.fileops` "F-3…", "F-4/F-7…", "F-8/F-9/F-10…"; `m2.view` "Ctrl+Enter opens viewer.html…"; `m3.lightbox` "M-10…" |
| README with §9.4 platform notes | PASS | README.md "Platform notes" |
| `npm run zip` | PASS | `tabletop-0.1.0.zip`, 41 files, production build (seeder absent) |

- **Tests:** unit 200 (14 files, includes the MemoryProvider contract); contract on OPFS 112 (56 × native move and fallback); E2E 54 (M0 2, M1 9, M2 8, M3 6, M4 10, M5 8, M6 6, M7 5: 3 a11y and 2 perf, one of which is an expected failure).
- **Bundle:** app.html initial JS 44.4 KB gzipped (budget 150 KB); viewer.html 26.6 KB.
- **Perf (headless Chromium, OPFS):** `{"sidebarMs":88,"firstRows1kMs":41,"full1kMs":680,"firstRows10kMs":60,"full10kMs":6731,"longestTaskWhileScrollingMs":0}`.
- **Dev-server check:** browse, Properties of a file (real size), grid toggle, up, help overlay; no console errors.
- **Deviations:** optional provider method `listProgressive` (spec §15, pending review); Properties stats a file whose size hasn't arrived yet; the 10k full-listing budget is an expected-failure test.

## Manual checks for the user
- [ ] B-1: "Add folder" opens the real directory picker; the granted root persists across a browser restart.
- [ ] B-2: after a restart, a root shows a lock; Reconnect restores access; with "Allow on every visit" there is no prompt next time.
- [ ] Windows: the picker refuses system folders such as C:\Windows; granting a subfolder (Pictures, Documents) works.
- [ ] PDF: open a PDF in the in-app viewer and in a new tab; Chrome's PDF viewer renders it.
- [ ] Video: an H.264 .mp4 plays in Google Chrome; an HEVC phone video shows the codec message (unless there is a hardware decoder).
- [ ] "Save a copy…" from the unsupported-file panel saves the file through the system dialog.
- [ ] Lightbox on a real photo folder (1000+ items): ← → stay smooth, and memory in Chrome's task manager stays flat while you walk through it.
- [ ] Fullscreen (F) in the lightbox, and Esc leaves fullscreen first.
- [ ] Markdown: edit a real .md file, save, and confirm in another editor; edit the file outside Chrome while it is open, then Ctrl+S shows "Changed on disk".
- [ ] Closing a tab with unsaved edits shows Chrome's "Leave site?" prompt.
- [ ] F-6: drag files and a folder from Explorer/Nautilus into a folder; they copy in, and a clash shows the conflict dialog.
- [ ] F-5 across roots: with two roots open in two TableTop tabs, drag an item from one tab onto a folder in the other; it copies.
- [ ] F-12: "Save a copy…" from the context menu writes the file where you choose.
- [ ] Trash on a real folder: `.local-explorer-trash` appears in the folder on disk; Restore puts files back; Empty trash removes it.
- [ ] Grid view on a real photo folder: thumbnails appear quickly while scrolling, and phone videos show a frame (or the icon for codecs Chrome can't decode).
- [ ] Dark theme looks right across the app, viewer, lightbox and dialogs.
- [ ] Browse a real folder with 1k+ files: the first rows appear quickly and scrolling is smooth (mid-range laptop).
- [ ] §9.1 on a real disk: a folder of ~10k files. Rows appear at once; note how long until the status bar's count is final and sizes are filled in (the 2 s budget fails on OPFS; see Known issues).
- [ ] §9.1: TableTop opens to the sidebar quickly on a mid-range laptop (headless: under 130 ms).
- [ ] §9.3 with a screen reader (NVDA or Orca): the file grid announces names, the lightbox announces "n / total", dialogs announce their titles.
- [ ] `npm run zip`, then load the unzipped package in Chrome: it works without the demo root button.
