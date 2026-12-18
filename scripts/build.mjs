import { context, build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const watch = process.argv.includes('--watch');

// PII_E2E=1 makes the practice build: it knows the twelve mock brokers of the sandbox and may
// talk to http://*.test, which only resolves on a machine that maps those names on purpose.
// It goes to dist-e2e so it can never be mistaken for the extension that gets shipped.
const e2e = process.env.PII_E2E === '1';
const out = e2e ? 'dist-e2e' : 'dist';

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync('public', out, { recursive: true });

if (e2e) {
  const manifest = JSON.parse(readFileSync(`${out}/manifest.json`, 'utf8'));
  manifest.name = 'OnePII (practice build)';
  manifest.host_permissions = ['http://*.test/*'];
  writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest, null, 2));
}

// Unminified on purpose: anyone reviewing the extension can read what it does.
const common = {
  bundle: true,
  target: 'chrome120',
  minify: false,
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'info',
  outdir: out,
  define: { __PII_E2E__: String(e2e) }
};

const targets = [
  { entryPoints: { background: 'src/background/index.ts' }, format: 'esm' },
  { entryPoints: { content: 'src/content/index.ts' }, format: 'iife' },
  { entryPoints: { oneshot: 'src/content/oneshot.ts' }, format: 'iife' },
  { entryPoints: { agentpage: 'src/content/agentpage.ts' }, format: 'iife' },
  { entryPoints: { app: 'src/app/app.ts' }, format: 'iife' },
  { entryPoints: { popup: 'src/popup/popup.ts' }, format: 'iife' }
];

if (watch) {
  for (const t of targets) {
    const ctx = await context({ ...common, ...t });
    await ctx.watch();
  }
  console.log('Watching for changes. Reload the extension in chrome://extensions after each build.');
} else {
  await Promise.all(targets.map((t) => build({ ...common, ...t })));
}
