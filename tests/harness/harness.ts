// Runs the provider contract against FsAccessProvider on fresh OPFS folders. Results go on
// window.__contractResults (spec §10.1; driven by tests/e2e/contract.opfs.spec.ts).
import { createRunner } from '../contract/miniRunner';
import { defineSuites } from './suites';
import { FsAccessProvider } from '../../src/providers/FsAccessProvider';
import { memoryRootStore } from '../../src/providers/rootStore';
import { addOpfsRoot } from '../../src/providers/opfsRoot';

const runner = createRunner();
defineSuites(runner.api, async (forceMoveFallback) => {
  const provider = new FsAccessProvider({ store: memoryRootStore(), forceMoveFallback });
  const a = await addOpfsRoot(provider, 'contract-A', 'A', true);
  const b = await addOpfsRoot(provider, 'contract-B', 'B', true);
  return {
    provider,
    rootA: a.id,
    rootB: b.id,
    setFaults: (h) => {
      provider.faults = h;
    },
  };
});

window.__runContract = async () => {
  const results = await runner.run();
  window.__contractResults = results;
  const failed = results.filter((r) => !r.ok);
  document.getElementById('out')!.textContent =
    `${results.length - failed.length}/${results.length} passed\n` +
    failed.map((f) => `FAIL ${f.name}: ${f.error}`).join('\n');
  return results;
};
