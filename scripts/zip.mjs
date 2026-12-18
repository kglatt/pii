// Packs dist/ into onepii.zip (for sharing or uploading to the Chrome Web Store).
import { zipSync } from 'fflate';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = 'dist';
const files = {};

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else files[relative(root, full).split('\\').join('/')] = readFileSync(full);
  }
}

walk(root);
writeFileSync('onepii.zip', zipSync(files, { level: 9 }));
console.log(`Wrote onepii.zip (${Object.keys(files).length} files)`);
