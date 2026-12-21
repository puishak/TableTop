import { defineConfig } from '@playwright/test';

// Two projects:
//  - contract: runs the provider contract suite against FsAccessProvider on an OPFS root,
//    on a harness page served by `vite preview --mode harness` (localhost, no extension).
//  - e2e: loads the built unpacked extension (dist/) into Playwright's Chromium.
// Node global; declared locally because @types/node is not a project dependency.
declare const process: { argv: string[] };
const contractRun = process.argv.some((a) => a === '--project=contract');

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  timeout: 60_000,
  // The contract project needs the harness build served on localhost (npm run test:contract builds it).
  webServer: contractRun
    ? {
        command: 'npx vite preview --mode harness',
        url: 'http://localhost:4173/tests/harness/contract.html',
        reuseExistingServer: false,
        timeout: 60_000,
      }
    : undefined,
  projects: [
    { name: 'contract', testMatch: /contract\..*\.spec\.ts$/ },
    { name: 'e2e', testIgnore: /contract\..*\.spec\.ts$/ },
  ],
});
