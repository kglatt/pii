import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(p, 'utf8');
const manifest = JSON.parse(read('public/manifest.json'));
const build = read('scripts/build.mjs');

describe('the extension pages', () => {
  it('is called OnePII everywhere a person sees a name', () => {
    expect(manifest.name).toBe('OnePII');
    expect(manifest.action.default_title).toBe('OnePII');
    expect(read('public/app.html')).toContain('<title>OnePII</title>');
    expect(read('public/popup.html')).toContain('<title>OnePII</title>');
  });

  it('opens a popup from the toolbar icon, and the popup file exists', () => {
    expect(manifest.action.default_popup).toBe('popup.html');
    expect(existsSync('public/popup.html')).toBe(true);
  });

  it('builds a script for every page that loads one', () => {
    for (const page of ['public/app.html', 'public/popup.html']) {
      for (const m of read(page).matchAll(/<script src="([^"]+)"/g)) {
        const entry = (m[1] as string).replace(/\.js$/, '');
        expect(build, `${page} loads ${m[1]} but build.mjs has no "${entry}" entry`).toContain(`{ ${entry}:`);
      }
    }
  });

  it('keeps pages free of inline scripts, so the strict CSP holds', () => {
    for (const page of ['public/app.html', 'public/popup.html']) {
      expect(read(page)).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
    }
  });
});
