// The OPFS contract suites: FsAccessProvider with native move() and with the fallback forced.
// Shared by the harness page (runs them) and the Playwright spec (only collects the names).
import {
  defineProviderContract,
  type ContractApi,
  type ContractEnv,
} from '../contract/provider.contract';

export const SUITES = [
  { label: 'FsAccessProvider on OPFS (native move)', forceMoveFallback: false },
  { label: 'FsAccessProvider on OPFS (move fallback)', forceMoveFallback: true },
] as const;

export function defineSuites(
  api: ContractApi,
  makeEnv: (forceMoveFallback: boolean) => Promise<ContractEnv>,
) {
  for (const s of SUITES) {
    api.describe(s.label, () => defineProviderContract(api, () => makeEnv(s.forceMoveFallback)));
  }
}
