import { describe, expect, it } from 'vitest';
import manifest from '../../public/manifest.json';

// §2.1 / §9.2 guard: no host permissions, no remote code, only the allowed permissions.
describe('manifest.json', () => {
  it('is MV3 with only the allowed permissions', () => {
    expect(manifest.manifest_version).toBe(3);
    for (const p of manifest.permissions) expect(['storage', 'unlimitedStorage']).toContain(p);
    expect(manifest).not.toHaveProperty('host_permissions');
    expect(manifest).not.toHaveProperty('optional_host_permissions');
    expect(manifest).not.toHaveProperty('content_security_policy');
  });

  it('uses a module service worker named background.js and no popup', () => {
    expect(manifest.background).toEqual({ service_worker: 'background.js', type: 'module' });
    expect(manifest.action).not.toHaveProperty('default_popup');
  });
});
