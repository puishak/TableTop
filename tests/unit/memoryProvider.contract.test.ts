import { describe, it, expect, beforeEach } from 'vitest';
import { defineProviderContract, type ContractApi } from '../contract/provider.contract';
import { MemoryProvider } from '../../src/providers/MemoryProvider';

const api = { describe, it, expect, beforeEach } as unknown as ContractApi;

for (const native of [true, false]) {
  describe(`MemoryProvider (native move ${native ? 'on' : 'off'})`, () => {
    defineProviderContract(api, async () => {
      const provider = new MemoryProvider();
      provider.nativeMoveEnabled = native;
      const a = provider.createRoot('A');
      const b = provider.createRoot('B');
      return {
        provider,
        rootA: a.id,
        rootB: b.id,
        setFaults: (h) => {
          provider.faults = h;
        },
      };
    });
  });
}

describe('MemoryProvider extras', () => {
  it('reports permission per root', async () => {
    const p = new MemoryProvider();
    const r = p.createRoot('R', { granted: false });
    expect(await p.ensurePermission(r.id)).toBe(false);
    p.setGranted(r.id, true);
    expect(await p.ensurePermission(r.id)).toBe(true);
  });
});
