# TableTop

A minimal, fast, keyboard-friendly file browser for local folders. It runs as a Chrome extension page (Chrome 122+, Windows and Linux), makes no network requests and sends no telemetry.

With TableTop you can:
- browse folders you grant, in a list or grid view, with sorting, filtering and favorites;
- view images, video, audio, PDFs and text, or step through a folder's media in a lightbox;
- read and edit Markdown, with a live preview and an outline;
- copy, move, rename, duplicate and delete files, with conflict handling, undo, and an app trash you can restore from.

The full spec is [docs/requirements.md](docs/requirements.md).

## Install (unpacked)
```sh
npm install
npm run build        # outputs dist/
```
1. In Chrome, open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select `dist/`.
3. Click the toolbar icon to open TableTop, then use **Add folder** to grant a folder.

For a release package, run `npm run zip`. It builds and writes `tabletop-<version>.zip`, which you can upload to the Chrome Web Store or unzip and load unpacked.

When Chrome asks for access to a folder, choosing **Allow on every visit** keeps the grant across restarts. Otherwise, the sidebar shows a **Reconnect** button for that folder after Chrome restarts.

## Keyboard
Press `?` in the app for the full list. The main keys:

| Key | Action |
|---|---|
| Arrows, Home/End, PageUp/PageDown | Move in the file list |
| Enter / Backspace | Open / go up |
| Ctrl+Enter / Shift+Enter | Open in a new tab / window |
| F2, Delete, Shift+Delete | Rename, move to trash, delete permanently |
| Ctrl+C / Ctrl+X / Ctrl+V | Copy / cut / paste |
| Alt+N | New folder (Chrome reserves Ctrl+Shift+N) |
| Ctrl+E, Ctrl+S | Markdown: edit or preview, save |
| Ctrl+H | Show hidden files |
| Alt+G, Alt+P, Alt+Enter | Grid view, preview pane, properties |

## Platform notes
- **Windows:** Chrome's folder picker blocks some system locations, such as the Windows folder, and some user-profile roots. Grant specific subfolders instead (for example `Pictures` or `Documents\Notes`). TableTop rejects names Windows reserves (`CON`, `NUL`, `COM1`…, and names ending in a dot or space) when you rename or create items.
- **Linux:** Google Chrome builds include H.264/AAC. Some distributions' Chromium builds don't, so MP4 playback may fail there; TableTop then shows a codec error with a **Save a copy** button, so you can open the file in another player.
- **HEVC/H.265** (common for phone videos) plays only where a hardware decoder is available. Otherwise TableTop shows the codec error, not a blank player.
- **Large folders:** names appear at once and sizes and dates fill in as Chrome reports them. Chrome takes a few seconds to list a folder of ~10,000 files; TableTop stays responsive while it does.
- **Trash:** TableTop's trash is a hidden `.local-explorer-trash` folder inside each granted folder, because a web page can't reach the system Recycle Bin. **Empty trash** deletes those items for good.

## Development
```sh
npm run dev          # http://localhost:5173/app.html
npm run check        # typecheck, lint, unit tests, contract tests on OPFS, build and bundle budget
npm run test:e2e     # build, then Playwright against the unpacked extension
```
Run `npx playwright install chromium` once before running the Playwright tests. E2E tests need Playwright's Chromium, because branded Chrome no longer accepts `--load-extension`.

In development builds, the sidebar has an **Add demo root (OPFS)** button. It seeds a fixture tree in the browser's private file system: images, videos, Markdown, a PDF and a 10k-entry folder. Production builds leave it out.

Project notes for contributors (and for Claude Code) are in [CLAUDE.md](CLAUDE.md), [docs/plan.md](docs/plan.md) and [docs/progress.md](docs/progress.md).
