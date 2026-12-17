import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
  packages: Record<string, { version: string }>;
};

it.each([
  ['cross-spawn', '7.0.0', '7.1.1'],
  ['minimatch', '7.0.0', '11.0.8'],
  ['vite', '0.0.0', '8.3.7'], // GHSA-p4f5-76q4-ffq7
])('keeps %s outside the blocked version range', (name, start, fixed) => {
  const versions = new Intl.Collator('en', { numeric: true });
  for (const [path, { version }] of Object.entries(packages)) {
    if (!path.endsWith('/' + name)) continue;
    expect(version, path).toMatch(/^\d+\.\d+\.\d+$/);
    const affected = versions.compare(version, start) >= 0 && versions.compare(version, fixed) < 0;
    expect.soft(affected, path + '@' + version).toBe(false);
  }
});
