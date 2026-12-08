// DESIGN.pdf acceptance: no hex colours or px sizes outside src/styles/tokens.css (media-query breakpoints excepted).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const bad = [];
const walk = (d) => readdirSync(d, { withFileTypes: true }).forEach((e) => {
  const p = join(d, e.name);
  if (e.isDirectory()) return walk(p);
  if (!/\.(css|tsx)$/.test(e.name) || e.name === 'tokens.css') return;
  readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
    if (/@media/.test(line)) return;
    if (/#[0-9a-fA-F]{3,8}\b(?![-\w])|\b\d+(\.\d+)?px\b/.test(line)) bad.push(`${p}:${i + 1}: ${line.trim()}`);
  });
});
['src', 'apps/mobile/src'].forEach(walk);
if (bad.length) { console.error('Hard-coded colour/size outside tokens.css:\n' + bad.join('\n')); process.exit(1); }
console.log('tokens ok');
