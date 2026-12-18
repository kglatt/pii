import { context, build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

const watch = process.argv.includes('--watch');

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
cpSync('public', 'dist', { recursive: true });

// Unminified on purpose: anyone reviewing the extension can read what it does.
const common = {
  bundle: true,
  target: 'chrome120',
  minify: false,
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'info',
  outdir: 'dist'
};

const targets = [
  { entryPoints: { background: 'src/background/index.ts' }, format: 'esm' },
  { entryPoints: { content: 'src/content/index.ts' }, format: 'iife' },
  { entryPoints: { oneshot: 'src/content/oneshot.ts' }, format: 'iife' },
  { entryPoints: { app: 'src/app/app.ts' }, format: 'iife' }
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
