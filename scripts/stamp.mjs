// Schreibt Dateiliste und Prüfsumme in sw.js. Vor jeder Veröffentlichung ausführen.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const walk = d => readdirSync(join(root, d)).sort().flatMap(f => (statSync(join(root, d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const files = ['index.html', 'manifest.webmanifest', ...['css', 'fonts', 'icons', 'js'].flatMap(walk)].filter(f => !f.endsWith('.txt'));
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(root, f)));
const sw = readFileSync(join(root, 'sw.js'), 'utf8');
hash.update(sw.replace(/^const (?:VERSION|FILES) = .*$/gm, ''));
const list = ['./', ...files.filter(f => f !== 'index.html')];
const out = sw
  .replace(/^const VERSION = .*$/m, `const VERSION = '${hash.digest('hex').slice(0, 12)}';`)
  .replace(/^const FILES = .*$/m, `const FILES = ${JSON.stringify(list)};`);
if (process.argv.includes('--check')) {
  if (out !== sw) { console.error('sw.js ist veraltet: npm run stamp ausführen'); process.exit(1); }
} else writeFileSync(join(root, 'sw.js'), out);
