# TableTop: Chrome Extension Requirements

> Working name. A minimal, fast, keyboard-friendly file browser for local folders, running as a Chrome extension page.
> Version: 1.0 draft · Target: Chrome 122+ (desktop) on **Windows and Linux**.

---

## 1. Goals and non-goals

### 1.1 Goals
1. Browse local folders in a Chrome tab: navigate, sort, select, preview.
2. Do the common file-manager operations: create, rename, copy, move, delete (to an app trash), and open in a new tab or window.
3. View common media well: images and videos in a **lightbox with ← / → navigation across all media in the folder**.
4. Give **Markdown first-class support**: rendered view, edit with live split preview, save.
5. Create and edit plain-text files.
6. Stay **minimal**: small bundle, no backend, no network access, no telemetry.
7. Put all file access behind a **storage provider interface**, so a native-helper backend can be added in v2 without rewriting the UI.

### 1.2 Non-goals (v1)
- Arbitrary absolute-path browsing (e.g. typing `C:\Users\...`). The user grants root folders instead.
- Sending deletes to the real OS Recycle Bin. v1 uses an app-level trash (see §6.5).
- Opening files in native OS applications.
- Cloud storage, archives (zip), image editing, bulk rename, full-text search.
- Android, macOS-specific testing, Firefox and Safari.

---

## 2. Architecture

### 2.1 Runtime model
- **Manifest V3** extension.
- Clicking the toolbar action opens (or focuses) a full-tab extension page: `app.html`.
- File access uses the **File System Access API** (`showDirectoryPicker`, `FileSystemDirectoryHandle`, `FileSystemFileHandle`) from extension pages. Never call it from the service worker.
- Granted root handles are stored in **IndexedDB**. On launch the app calls `queryPermission()`. If the result is `prompt`, show a "Reconnect" button that calls `requestPermission({mode:'readwrite'})`, which needs a user gesture. Chrome 122+ can offer "Allow on every visit".
- Settings live in `chrome.storage.local`.
- **No host permissions and no remote code.** Manifest permissions: `storage`, plus `unlimitedStorage` only if the thumbnail cache needs it.

### 2.2 Pages / entry points
| Entry | Purpose |
|---|---|
| `app.html` | Main explorer UI |
| `viewer.html?root=<rootId>&path=<encodedPath>` | Standalone viewer for "Open in new tab/window". It re-resolves the handle from IndexedDB, so it survives refresh and does not depend on the opener tab staying open. |
| `background.ts` (service worker) | Only handles the action click (open/focus `app.html`). No file logic. |

**Do not** implement "open in new tab" with `blob:` URLs created in the explorer tab. Those URLs die when the creating document closes. Use `viewer.html` for everything. Exception: a PDF may be shown inside `viewer.html` through an iframe/embed of a blob URL that `viewer.html` creates itself.

### 2.3 Storage provider abstraction (required)
All UI code talks to this interface, never to FS Access handles directly.

```ts
type EntryKind = 'file' | 'directory';
interface Entry { name: string; path: string; kind: EntryKind; size?: number; lastModified?: number; mime?: string; }
interface RootInfo { id: string; name: string; provider: 'fsaccess' | 'native'; }

interface FileSystemProvider {
  listRoots(): Promise<RootInfo[]>;
  addRoot(): Promise<RootInfo>;                       // user gesture; opens picker
  removeRoot(rootId: string): Promise<void>;
  ensurePermission(rootId: string, mode: 'read'|'readwrite'): Promise<boolean>;
  list(rootId: string, dirPath: string, signal?: AbortSignal): AsyncIterable<Entry>;
  listProgressive?(rootId: string, dirPath: string, signal: AbortSignal | undefined, onDetail: (path: string, entry: Entry | null) => void): AsyncIterable<Entry>; // optional: names first, metadata via onDetail before it ends (§9.1)
  stat(rootId: string, path: string): Promise<Entry>;
  readFile(rootId: string, path: string): Promise<File>;
  writeFile(rootId: string, path: string, data: Blob | string, opts?: { overwrite?: boolean }): Promise<void>;
  createDirectory(rootId: string, path: string): Promise<void>;
  rename(rootId: string, path: string, newName: string): Promise<void>;
  copy(src: Loc, destDir: Loc, opts: ConflictOpts, progress?: ProgressCb, signal?: AbortSignal): Promise<void>;
  move(src: Loc, destDir: Loc, opts: ConflictOpts, progress?: ProgressCb, signal?: AbortSignal): Promise<void>;
  delete(rootId: string, path: string, opts: { permanent: boolean }): Promise<void>;
  capabilities(): ProviderCapabilities;               // e.g. { realTrash, openInOsApp, absolutePaths, watch }
  watch?(rootId: string, dirPath: string, onChange: () => void): () => void; // only if capabilities().watch; returns unsubscribe
}

interface Loc { rootId: string; path: string; }
type ConflictChoice = 'replace' | 'skip' | 'keepBoth';
interface ConflictOpts {
  // Called for each name clash; the ops layer shows the F-7 dialog. applyToAll reuses the choice for later clashes.
  onConflict: (c: { src: Loc; dest: Loc; kind: EntryKind }) => Promise<{ choice: ConflictChoice; applyToAll: boolean }>;
}
type ProgressCb = (p: { bytesDone: number; bytesTotal?: number; currentPath: string; itemsDone: number; itemsTotal?: number }) => void;
interface ProviderCapabilities { realTrash: boolean; openInOsApp: boolean; absolutePaths: boolean; watch: boolean; nativeMove: boolean; }
```
- `delete(..., {permanent:false})` is only valid when `capabilities().realTrash` is true; `FsAccessProvider` rejects it. The v1 app trash (§6 F-8) lives in the ops layer, built on provider primitives.
- v1 implementation: `FsAccessProvider`.
- Test implementations: `MemoryProvider` (unit tests) and an OPFS-backed root (E2E tests, see §10).
- v2 placeholder: `NativeHostProvider`. A stub file with TODOs only; do not implement it.
- The UI hides or disables actions based on `capabilities()`.

### 2.4 FS Access implementation notes
- **Rename/move a file:** use `FileSystemFileHandle.move()` when available (feature-detect). Fall back to stream copy, then delete.
- **Rename/move a directory:** directory `move()` may be unsupported. Implement recursive copy, then delete, with progress, and abort cleanly on failure (never delete the source unless the copy fully succeeded).
- **Copy a file:** `file.stream().pipeTo(writable)`. Never read whole large files into memory.
- **Cross-root copy/move:** must work (both roots granted). Cross-root move = copy, then delete.
- **Delete:** `removeEntry(name, {recursive:true})` on the parent, or `handle.remove()` where supported.
- **Change detection:** if `FileSystemObserver` exists, use it to refresh the current folder. Otherwise refresh on window focus and on a manual Refresh (F5 / button).
- **Path model:** POSIX-style relative paths inside a root (`photos/2024/img.jpg`). The root itself is `""`.

---

## 3. Tech stack

| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict) | |
| Build | Vite, multi-page build (`app.html`, `viewer.html`, background) | Static `manifest.json` in `public/`. No extension framework needed. |
| UI | Preact + `@preact/signals` | React-compatible API, ~4 KB. No CSS framework. |
| Styling | Plain CSS with CSS variables | Light/dark from `prefers-color-scheme` plus a manual toggle. |
| Markdown render | `markdown-it` (+ `markdown-it-task-lists`, `markdown-it-anchor`) | GFM tables, task lists, strikethrough, footnotes optional. |
| Sanitizing | `DOMPurify` | Every rendered HTML string passes through it. |
| Code highlighting | `highlight.js` (core plus ~20 common languages, lazy) | Used in Markdown code fences and the text viewer. |
| Text/MD editor | CodeMirror 6 (`@codemirror/lang-markdown`, basic setup) | Lazy-loaded only when editing. |
| PDF | Chrome's built-in PDF viewer (blob URL in `<iframe>`/`<embed>` inside `viewer.html`) | Fallback to `pdfjs-dist` only if the built-in viewer fails inside the extension page. |
| Persistence | `idb-keyval` (handles), `chrome.storage.local` (settings) | |
| Virtualized list | Small custom windowing or `@tanstack/virtual-core` | Must handle 10k entries. |
| Unit tests | Vitest + `fake-indexeddb` + `MemoryProvider` | |
| E2E tests | Playwright (Chromium, unpacked extension loaded) | Uses an OPFS root to avoid the native picker. |
| Lint/format | ESLint + Prettier | |

Bundle budget: initial `app.html` JS ≤ 150 KB gzipped. CodeMirror, highlight.js languages and pdf.js are lazy chunks.

---

## 4. UI layout

```
┌───────────────────────────────────────────────────────────────────────┐
│ ◀ ▶ ▲  ⟳ │ Root ▸ photos ▸ 2024            │ 🔍 filter │ ☰/▦ │ ⚙   │  toolbar
├────────────┬──────────────────────────────────────────┬───────────────┤
│ ROOTS      │ Name            Size   Modified   Type   │  Preview pane │
│ 📁 Photos  │ 📁 trip                                  │  (toggle P)   │
│ 📁 Notes   │ 🖼 img_001.jpg  2.1MB  2024-06-01 JPEG   │               │
│ + Add      │ 🎞 clip.mp4     40MB   ...               │               │
│ FAVORITES  │ 📝 readme.md                             │               │
│ ★ notes/wk │                                          │               │
│ 🗑 Trash   │                                          │               │
├────────────┴──────────────────────────────────────────┴───────────────┤
│ 3 items selected · 42.1 MB             status / progress of operations │
└───────────────────────────────────────────────────────────────────────┘
```

- **Sidebar:** granted roots (with reconnect state), favorites (pinned folders), Trash.
- **Toolbar:** back, forward, up, refresh, clickable breadcrumb (also editable as a relative path), filter box, list/grid toggle, settings.
- **Main:** list view (sortable columns: name, size, modified, type) or grid view (thumbnails).
- **Preview pane (toggle):** quick preview of the selected item (image, video poster, first lines of text, rendered MD, PDF page) plus metadata.
- **Status bar:** selection count/size; progress and cancel for long operations.

---

## 5. Functional requirements: browsing

| ID | Requirement | Acceptance criteria |
|---|---|---|
| B-1 | Add root folder | "Add folder" opens the directory picker with `mode:'readwrite'`. The root appears in the sidebar and persists across browser restarts. |
| B-2 | Reconnect root | After a restart, a root without permission shows a lock icon. One click restores access. Granting "Allow on every visit" means no prompt next time. |
| B-3 | Remove root | Removes it from the sidebar and IndexedDB. Never touches disk. |
| B-4 | List directory | Folders first, then files. Default sort is name (natural sort: `img2` < `img10`), case-insensitive. Streams entries; first paint ≤ 300 ms for 1k entries. |
| B-5 | Sort | Click a column header to sort; click again to reverse. The sort is remembered per session. |
| B-6 | Filter | Typing filters the current folder by name substring (case-insensitive). Esc clears. |
| B-7 | Hidden files | Dotfiles are hidden by default; toggle with Ctrl+H. |
| B-8 | Navigation | Back/forward history; Up (Alt+↑ / Backspace); double-click or Enter opens a folder; breadcrumb segments are clickable. |
| B-9 | Selection | Click, Ctrl+click, Shift+click, Ctrl+A, rubber-band in grid (optional), arrow keys move focus, Space toggles. |
| B-10 | Views | List and grid views. Grid shows thumbnails for images (and video, see M-8). Toggle persists. |
| B-11 | Favorites | Pin/unpin the current folder. Favorites persist. |
| B-12 | Large folders | 10k entries scroll smoothly (virtualized), no UI freeze > 100 ms. |
| B-13 | URL state | `app.html#/<rootId>/<path>` reflects the location. Reload returns to the same folder; browser back/forward work. |
| B-14 | Properties | Alt+Enter or context menu → Properties: name, path, size (folder size computed on demand, cancellable), modified, type. |

---

## 6. Functional requirements: file operations

All mutating operations go through an **operation queue** with progress, cancel, and a result toast. Errors name the file and the reason.

| ID | Requirement | Acceptance criteria |
|---|---|---|
| F-1 | New folder | Alt+N (Ctrl+Shift+N is reserved by Chrome) creates "New folder" (de-duplicated as "New folder (2)") in inline rename mode. |
| F-2 | New text file | Ctrl+Alt+N / menu: choose `.txt` or `.md` (default `.md`). Creates "Untitled.md", opens inline rename, then opens it in the editor. |
| F-3 | Rename | F2 or slow double-click → inline rename. The extension part is not preselected for files. Rejects invalid names: empty, `/ \ : * ? " < > \|`, trailing dot/space, Windows reserved names (`CON`, `NUL`, `COM1`…). Rejects collisions with an inline error. |
| F-4 | Copy / Cut / Paste | Ctrl+C / Ctrl+X / Ctrl+V with an internal clipboard (multi-select, cross-folder, cross-root). Cut items render dimmed until pasted. |
| F-5 | Drag and drop (internal) | Drag to a folder or breadcrumb segment = move (same root); hold Ctrl = copy. Cross-root drag defaults to copy. |
| F-6 | Drag and drop (from OS) | Dropping files/folders from the OS file manager copies them into the current folder (use `DataTransferItem.getAsFileSystemHandle()`, falling back to `getAsFile()`). |
| F-7 | Conflicts | On a name clash, a dialog offers Replace / Skip / Keep both ("name (2).ext"), plus "Apply to all". For a folder clashing with a folder, Replace means **merge**: copy into the existing folder; clashes inside it are resolved per file (honoring "Apply to all"). |
| F-8 | Delete to app trash | Delete key → move into `<root>/.local-explorer-trash/<timestamp>/…`, with a metadata JSON recording the original path. An undo toast stays for 8 s. No confirmation for trash moves. |
| F-9 | Trash view | Sidebar "Trash" lists trashed items per root with Restore and Delete permanently. "Empty trash" asks for confirmation. |
| F-10 | Permanent delete | Shift+Delete → confirm dialog ("cannot be undone", item count) → permanent removal. |
| F-11 | Duplicate | Ctrl+D creates "name (copy).ext" in the same folder. |
| F-12 | Download / Save copy | Context menu "Save a copy…" uses `showSaveFilePicker`. |
| F-13 | Copy path | Context menu "Copy relative path" to the clipboard. |
| F-14 | Integrity | Copy/move never leaves a partial destination file silently: on failure or cancel, the partial target is removed and the source is untouched. Move deletes the source only after a successful copy. |

---

## 7. Functional requirements: opening and viewing

### 7.1 Open behaviour
| Action | Behaviour |
|---|---|
| Double-click / Enter on file | Opens in the in-app viewer (overlay for media, editor/reader view for text/MD/PDF). |
| Ctrl+Enter / middle-click / menu "Open in new tab" | `chrome.tabs.create({url: viewer.html?...})` |
| Shift+Enter / menu "Open in new window" | `chrome.windows.create({url: viewer.html?...})` |
| Unsupported type | Info panel: name, size, type, "Save a copy…", "Open as text" (with a warning for binary). |

### 7.2 Supported types
| Category | Extensions | Viewer |
|---|---|---|
| Image | jpg, jpeg, png, gif, webp, avif, bmp, ico, svg | `<img>` (SVG only via `<img>`, never inlined) |
| Video | mp4, m4v, webm, ogv, mov; mkv best-effort; HEVC/H.265 only if the machine has a hardware decoder | `<video controls>` |
| Audio | mp3, wav, ogg, oga, opus, flac, m4a, aac | `<audio controls>` (in the lightbox, not part of ← → navigation unless the setting is on) |
| PDF | pdf | Built-in Chrome viewer (see §3) |
| Markdown | md, markdown, mdx (rendered as plain MD) | §8 |
| Text/code | txt, log, csv, tsv, json, yaml, yml, toml, ini, xml, html (as source), css, js, ts, py, cs, ps1, sh, sql, etc. | Text viewer with highlighting; editable |

- Detect by extension first. If a "playable" video fails (`error` event / `canPlayType` empty), show "This format/codec isn't supported by Chrome on this machine" plus Save a copy.
- Text files > 5 MB open read-only with a notice; > 50 MB show the first 1 MB only.

### 7.3 Media lightbox (key feature)
| ID | Requirement | Acceptance criteria |
|---|---|---|
| M-1 | Open | Opening any image or video opens a full-window overlay at that item. |
| M-2 | Sequence | The sequence = all images **and videos** in the current folder, in the **current sort order and filter**. Shows "7 / 143". |
| M-3 | Navigate | ← / → (and on-screen arrows, swipe on touchpad optional) go to prev/next. Home/End go to first/last. Wrap-around is off by default (setting). |
| M-4 | Video behaviour | Videos autoplay muted=false when navigated to (setting). Leaving a video pauses it and frees the element. Space = play/pause; when a video is focused, `,`/`.` step a frame (optional), and Shift+←/→ seek ±5 s (plain ←/→ stay reserved for navigation). |
| M-5 | Image behaviour | Fit-to-screen by default; Z or double-click toggles 100%; mouse-wheel zoom + drag pan; R rotates the view 90° (view only, no file change). |
| M-6 | Preload | Preload the previous/next image (decode via `img.decode()`); do not preload videos beyond metadata. |
| M-7 | Memory | Revoke object URLs for items more than 2 positions away. 1000+ item folders must not grow memory unbounded. |
| M-8 | Thumbnails strip | Optional bottom filmstrip (T toggles) with lazy thumbnails. Video thumbnails come from a frame at ~1 s (lazy, cancellable). |
| M-9 | Actions in lightbox | Delete (→ trash, then advance to the next item), F2 rename, I = info panel, F = fullscreen, Ctrl+Enter = open in new tab, Esc = close and return focus to the item in the list. |
| M-10 | Same in viewer.html | The standalone viewer for a media file supports the same ← → navigation over its folder. |

---

## 8. Markdown support

| ID | Requirement | Acceptance criteria |
|---|---|---|
| MD-1 | Render | GFM: headings, lists, task lists (read-only checkboxes), tables, fenced code with highlighting, blockquotes, strikethrough, autolinks, heading anchors. Output sanitized by DOMPurify. |
| MD-2 | Modes | Three modes: **Read** (default), **Edit** (editor only), **Split** (editor + live preview, debounced ≤ 150 ms). Ctrl+E cycles. The mode is remembered. |
| MD-3 | Relative images | `![](./img/a.png)` and `![](../x.jpg)` resolve against the file's folder through the provider and load as object URLs. Missing images show a broken-image placeholder with the path. |
| MD-4 | Relative links | Links to other `.md` files within the root open in the same viewer (Ctrl+click → new tab). Links to folders navigate the explorer. External links open in a new tab with `rel="noopener noreferrer"`. `#anchor` links scroll. |
| MD-5 | Outline | Toggleable table of contents from headings (sidebar in Read mode). |
| MD-6 | Save | Ctrl+S saves. A dirty indicator (●) appears in the title. Closing or navigating with unsaved changes prompts Save / Discard / Cancel (plus `beforeunload`). |
| MD-7 | External change | If the file's `lastModified` changed on disk since opening, warn on save: "Changed on disk — Overwrite / Reload / Cancel". |
| MD-8 | Scroll sync | Split mode keeps the preview roughly in sync with the editor scroll (block-level mapping is enough). |
| MD-9 | Front matter | YAML front matter is hidden in Read mode and shown as a small collapsible metadata block. |
| MD-10 | Styling | A readable typographic stylesheet (max-width ~ 80ch, good code-block contrast) that respects light/dark. |

Plain text files use the same editor (without preview), Ctrl+S save, dirty tracking, and external-change detection.

---

## 9. Non-functional requirements

### 9.1 Performance
- Cold open of `app.html` to an interactive sidebar: ≤ 500 ms on a mid-range laptop.
- Listing 1k entries: first rows ≤ 300 ms; 10k entries: fully listed ≤ 2 s, UI responsive throughout.
- Thumbnail generation: concurrency ≤ 4, `createImageBitmap` with resize options, rendered via OffscreenCanvas where possible; cache by `(path, size, lastModified)` in memory (LRU) and optionally IndexedDB.
- Copy/move uses streams; memory use is independent of file size.

### 9.2 Security and privacy
- MV3 default CSP. No `eval`, no remote scripts, fonts or images. No network requests at all.
- All Markdown/HTML is sanitized. SVG is rendered only through `<img>`. HTML files are shown as source, never rendered.
- Never put file contents or paths in URLs other than the extension's own `viewer.html` query string.
- Destructive actions follow §6 (trash by default, confirm for permanent delete).
- The app trash folder name is fixed and excluded from listings unless hidden files are shown.

### 9.3 Accessibility and UX
- Fully keyboard-operable. Visible focus rings. ARIA roles: `tree` for the sidebar, `grid`/`listbox` for the file list, `dialog` for modals.
- Respects `prefers-reduced-motion`.
- All shortcuts are listed in a "?" help overlay.

### 9.4 Platform notes (document in README)
- **Windows:** Chrome's picker blocks some system locations (e.g. the Windows folder) and some user-profile roots. Users should grant specific subfolders (Pictures, Documents\Notes…). Reserved file names are enforced (F-3).
- **Linux:** Google Chrome builds include H.264/AAC. Some distro Chromium builds do not, so MP4 playback may fail there.
- **HEVC/H.265** (common for phone videos) plays only with a hardware decoder. Show the codec error from §7.2, not a blank player.

---

## 10. Testing

### 10.1 Unit (Vitest)
- Path utilities, name validation (incl. Windows reserved names), natural sort, conflict naming ("(2)", "(copy)").
- Provider contract tests run against **both** `MemoryProvider` and `FsAccessProvider` backed by OPFS (`navigator.storage.getDirectory()` returns a real `FileSystemDirectoryHandle`, so no picker is needed). The `MemoryProvider` run uses Vitest; the OPFS run uses the same suite on a harness page driven by Playwright (`npm run test:contract`), since Node has no OPFS.
- Copy/move/delete/trash/restore including failure injection (throw mid-copy → no partial target, source intact).
- Markdown pipeline: sanitization (script/iframe/`onerror` stripped), relative image/link resolution.

### 10.2 E2E (Playwright, Chromium with the unpacked extension)
- A dev-only "Add demo root (OPFS)" button, compiled out of production builds, seeds a fixture tree: nested folders, 50 images, 3 videos (mp4, webm), md files with relative images and links, a PDF, a 10k-entry folder.
- Scenarios: navigate and breadcrumb; sort and filter; lightbox ← → across mixed images and videos, including the order matching the sort; MD edit → save → reload shows the change; rename; copy/paste with a conflict dialog; delete → undo; trash → restore; open in new tab renders `viewer.html` and survives reload.

### 10.3 Manual checklist (real folders, Windows + Linux)
- Grant a real Pictures folder, restart Chrome, reconnect ("Allow on every visit").
- Large phone-video folder (HEVC + H.264) shows the correct error vs playback.
- Drag files in from Explorer / Nautilus.

---

## 11. Project structure

```
local-explorer/
├─ public/manifest.json, icons/
├─ src/
│  ├─ app/            # app.html entry, layout, routing
│  ├─ viewer/         # viewer.html entry
│  ├─ background/     # service worker
│  ├─ components/     # FileList, Grid, Sidebar, Breadcrumb, Lightbox, MarkdownView, Editor, Dialogs, Toasts
│  ├─ providers/      # FileSystemProvider types, FsAccessProvider, MemoryProvider, NativeHostProvider (stub)
│  ├─ ops/            # operation queue, copy/move/delete/trash, conflict resolution
│  ├─ media/          # type detection, thumbnails, lightbox sequence
│  ├─ markdown/       # markdown-it setup, sanitizer, link/image resolver
│  ├─ state/          # signals: location, selection, clipboard, settings
│  └─ lib/            # paths, natural sort, name validation, idb
├─ tests/unit/  tests/e2e/  tests/fixtures/
├─ docs/requirements.md  (this file)
├─ CLAUDE.md
└─ README.md
```

Scripts: `dev` (Vite dev server on localhost with HMR; the FS Access API works on localhost), `build` (to `dist/`, load unpacked), `test`, `test:e2e`, `lint`, `typecheck`, `zip` (packaged release).

---

## 12. Milestones

| # | Scope | Done when |
|---|---|---|
| M0 | Scaffold: Vite + TS + Preact, manifest, action opens app tab, lint/test setup, CLAUDE.md | `npm run build` → load unpacked → the action opens a blank app; CI scripts pass |
| M1 | Provider interface, FsAccessProvider, MemoryProvider, roots (add/reconnect/remove), list view, navigation, sort/filter, URL state | B-1…B-8, B-13 pass; provider contract tests green |
| M2 | Open/view: type detection, image/video/audio/PDF/text viewers, `viewer.html`, open in new tab/window | §7.1, §7.2 pass |
| M3 | Media lightbox | M-1…M-7, M-9, M-10 pass |
| M4 | Markdown + text editing, new text file | MD-1…MD-10, F-2 pass |
| M5 | File operations: new folder, rename, copy/cut/paste, DnD, conflicts, trash/restore, permanent delete, operation queue | F-1, F-3…F-14 pass; failure-injection tests green |
| M6 | Grid view + thumbnails, filmstrip, favorites, properties, preview pane, settings, help overlay, dark mode | B-10, B-11, B-14, M-8 pass |
| M7 | Hardening: perf budgets, a11y pass, E2E suite, README (incl. platform notes), `zip` release | §9 budgets met; E2E green |

Dependency notes: the inline-rename step of F-2 (M4) and Delete/F2 in the lightbox (M-9, M3) need M5's file operations. They are deferred to M5 and verified there.

---

## 13. v2 (design only; do not build in v1)
**Native helper backend (`NativeHostProvider`):** a small Node or Python native-messaging host.
- Adds: absolute paths/drives, real Recycle Bin (Windows) / freedesktop Trash (Linux), "Open with default app", "Show in Explorer".
- Registration: Windows registry key under `HKCU\Software\Google\Chrome\NativeMessagingHosts\`; Linux JSON manifest in `~/.config/google-chrome/NativeMessagingHosts/`. Requires the `nativeMessaging` permission.
- Native messaging limits message size, so large file content should stream through a localhost-only HTTP endpoint with a per-session token, or stay on the FS Access path.
- Gated entirely by `capabilities()`; the v1 UI keeps working unchanged.

---

## 14. Open questions
1. Final name and icon.
2. Should the lightbox include audio files in ← → navigation by default? (Current default: no.)
3. Should the app trash auto-purge after N days? (Current default: never.)
4. Side panel mode (`chrome.sidePanel`) as a compact secondary UI: v1.1?

---

## 15. Change log
| Date | Change |
|---|---|
| 2026-12-20 | Moved to `docs/requirements.md`. |
| 2026-12-20 | F-1: New folder shortcut is Alt+N (Ctrl+Shift+N is reserved by Chrome). |
| 2026-12-20 | §2.3: defined `Loc`, `ConflictOpts`, `ProgressCb`, `ProviderCapabilities` (+ `nativeMove`); added optional `watch()`; `delete({permanent:false})` requires `realTrash`, app trash is in the ops layer. |
| 2026-12-20 | F-7: folder-on-folder Replace = merge. |
| 2026-12-20 | §10.1: OPFS contract run is driven by Playwright. |
| 2026-12-20 | §12: F-2 inline rename and M-9 Delete/F2 deferred to M5. |
| 2026-12-21 | §10.2: the dev-only demo root is also compiled into the E2E build (`vite build --mode e2e`, used by `npm run test:e2e`), because E2E runs against the built extension. Production `build`/`zip` still drop it, and a post-build check enforces that. (agent decision, pending review) |
| 2026-12-21 | §2.3: added optional `listProgressive(rootId, dirPath, signal, onDetail)` to `FileSystemProvider`. It yields entries as soon as names are known and reports size/lastModified through `onDetail` before ending, so the first rows paint before Chromium has finished iterating a large folder. `list()` is unchanged. (agent decision, pending review) |
| 2026-12-21 | §9.1: "10k entries fully listed ≤ 2 s" is not met on OPFS in Chromium (directory iteration alone takes ~3 s); first rows of a 10k folder appear in ~60 ms. Kept as an asserted, expected-to-fail test. (agent decision, pending review) |
