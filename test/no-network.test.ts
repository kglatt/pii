import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The promise to users is that nothing they paste, open or type is sent anywhere.
 * This guard fails the build if source code reaches for a network API, so adding
 * one has to be a deliberate, visible change.
 */

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? sourceFiles(full) : full.endsWith('.ts') ? [full] : [];
  });
}

const FORBIDDEN = [
  /\bfetch\s*\(/,
  /\bXMLHttpRequest\b/,
  /\bsendBeacon\b/,
  /\bWebSocket\b/,
  /\bEventSource\b/,
  /\bimportScripts\b/,
  /\beval\s*\(/,
  /\bnew Function\s*\(/,
  /\.innerHTML\s*=/,
  /\binsertAdjacentHTML\b/,
  /chrome\.storage\.sync/
];

describe('source guard', () => {
  const files = sourceFiles('src');

  it('finds the source files', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  for (const re of FORBIDDEN) {
    it(`never uses ${re.source}`, () => {
      const hits = files.filter((f) => re.test(readFileSync(f, 'utf8')));
      expect(hits).toEqual([]);
    });
  }

  it('declares no host permissions and no remote code in the manifest', () => {
    const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8'));
    expect(manifest.host_permissions).toBeUndefined();
    // Broker sites are asked for one by one, at run time, over https only.
    expect(manifest.optional_host_permissions).toEqual(['https://*/*']);
    expect(manifest.permissions).not.toContain('<all_urls>');
    expect(manifest.content_security_policy.extension_pages).toContain("connect-src 'none'");
  });
});
