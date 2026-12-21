import { defineConfig } from '@playwright/test';

// Two projects:
//  - contract: runs the provider contract suite against FsAccessProvider on an OPFS root,
//    on a harness page served by `vite preview --mode harness` (localhost, no extension).
//  - e2e: loads the built unpacked extension (dist/) into Playwright's Chromium.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  timeout: 60_000,
  projects: [
    { name: 'contract', testMatch: /contract\..*\.spec\.ts$/ },
    { name: 'e2e', testIgnore: /contract\..*\.spec\.ts$/ },
  ],
});
