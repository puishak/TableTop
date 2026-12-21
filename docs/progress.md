# TableTop progress

Working memory for the M1–M7 run. Conventions are in [CLAUDE.md](../CLAUDE.md). The plan is in [plan.md](plan.md).

## Status
- M0: done (`8186273`).
- M1 (browsing and providers): done. Gate green; see the M1 report.
- **M2 (open and view): next.**

## Next action
Start M2: re-read CLAUDE.md, this file, plan.md §M2 and spec §2.2, §7.1, §7.2, §9.2. First file: `src/media/types.ts` (extension → category), then install `highlight.js`.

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

## Known issues
(none yet)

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

## Manual checks for the user
- [ ] B-1: "Add folder" opens the real directory picker; the granted root persists across a browser restart.
- [ ] B-2: after a restart, a root shows a lock; Reconnect restores access; with "Allow on every visit" there is no prompt next time.
- [ ] Windows: the picker refuses system folders such as C:\Windows; granting a subfolder (Pictures, Documents) works.
- [ ] Browse a real folder with 1k+ files: the first rows appear quickly and scrolling is smooth (mid-range laptop).
