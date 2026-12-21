# TableTop

A minimal, fast, keyboard-friendly file browser for local folders, running as a Chrome extension page (Chrome 122+, Windows and Linux). It makes no network requests and sends no telemetry.

> Work in progress. See [docs/requirements.md](docs/requirements.md) for the spec.

## Build and load
```sh
npm install
npm run build        # outputs dist/
```
In Chrome, open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and select `dist/`. Click the toolbar icon to open TableTop.

## Development
```sh
npm run dev          # http://localhost:5173/app.html
npm run check        # typecheck + lint + unit + contract tests + build
npm run test:e2e     # Playwright against the unpacked extension
```
Run `npx playwright install chromium` once before the Playwright tests.

Platform notes (Windows and Linux) will be added in M7.
