// Minimal describe/it/expect/beforeEach for running the provider contract in a browser page.
import type { ContractApi, Matchers } from './provider.contract';

export interface CaseResult {
  name: string;
  ok: boolean;
  error?: string;
  ms: number;
}

declare global {
  interface Window {
    __runContract: () => Promise<CaseResult[]>;
    __contractResults?: CaseResult[];
  }
}

interface Case {
  name: string;
  fn: () => Promise<void> | void;
  hooks: Array<() => Promise<void> | void>;
}

function fmt(v: unknown): string {
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) =>
    deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
  );
}

function expect(actual: unknown): Matchers {
  const fail = (msg: string) => {
    throw new Error(msg);
  };
  return {
    toBe: (v) => void (Object.is(actual, v) || fail(`expected ${fmt(actual)} to be ${fmt(v)}`)),
    toEqual: (v) =>
      void (deepEqual(actual, v) || fail(`expected ${fmt(actual)} to equal ${fmt(v)}`)),
    toBeTruthy: () => void (actual || fail(`expected ${fmt(actual)} to be truthy`)),
    toBeFalsy: () => void (!actual || fail(`expected ${fmt(actual)} to be falsy`)),
    toContain: (v) =>
      void (
        (actual as unknown[] | string).includes(v as never) ||
        fail(`expected ${fmt(actual)} to contain ${fmt(v)}`)
      ),
    toHaveLength: (n) =>
      void (
        (actual as { length: number }).length === n ||
        fail(`expected length ${(actual as { length: number }).length} to be ${n}`)
      ),
    toBeGreaterThan: (n) => void ((actual as number) > n || fail(`expected ${fmt(actual)} > ${n}`)),
    not: {
      toBe: (v) =>
        void (!Object.is(actual, v) || fail(`expected ${fmt(actual)} not to be ${fmt(v)}`)),
      toContain: (v) =>
        void (
          !(actual as unknown[] | string).includes(v as never) ||
          fail(`expected ${fmt(actual)} not to contain ${fmt(v)}`)
        ),
    },
  };
}

export function createRunner() {
  const cases: Case[] = [];
  const prefix: string[] = [];
  const hookStack: Array<Array<() => Promise<void> | void>> = [[]];
  const api: ContractApi = {
    describe(name, fn) {
      prefix.push(name);
      hookStack.push([]);
      fn();
      hookStack.pop();
      prefix.pop();
    },
    it(name, fn) {
      cases.push({ name: [...prefix, name].join(' > '), fn, hooks: hookStack.flat() });
    },
    beforeEach(fn) {
      hookStack[hookStack.length - 1]!.push(fn);
    },
    expect,
  };
  async function run(): Promise<CaseResult[]> {
    const results: CaseResult[] = [];
    for (const c of cases) {
      const t0 = performance.now();
      try {
        for (const h of c.hooks) await h();
        await c.fn();
        results.push({ name: c.name, ok: true, ms: performance.now() - t0 });
      } catch (e) {
        const err = e as Error;
        results.push({
          name: c.name,
          ok: false,
          error: `${err?.name}: ${err?.message}`,
          ms: performance.now() - t0,
        });
      }
    }
    return results;
  }
  return { api, run, names: () => cases.map((c) => c.name) };
}
