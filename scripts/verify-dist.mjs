// Fails if the build that would be shipped contains anything meant only for practice runs.
import { readdirSync, readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync('dist/manifest.json', 'utf8'));
const problems = [];

if (manifest.host_permissions) problems.push('the shipped manifest declares host_permissions');
if (manifest.name.includes('practice')) problems.push('the shipped manifest is the practice build');
if (!manifest.content_security_policy.extension_pages.includes("connect-src 'none'")) problems.push("the CSP no longer says connect-src 'none'");

for (const f of readdirSync('dist').filter((n) => n.endsWith('.js'))) {
  const text = readFileSync(`dist/${f}`, 'utf8');
  for (const needle of ['peoplefinder-', 'optout-secure.example', 'removal-fast.example', 'http://*.test']) {
    if (text.includes(needle)) problems.push(`dist/${f} contains "${needle}" (mock broker data leaked into the shipped build)`);
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('dist ok: no host permissions, no mock brokers, network still locked down.');
