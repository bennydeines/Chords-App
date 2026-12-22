import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname } from 'node:path';
const root = new URL('..', import.meta.url).pathname, port = +process.env.PORT || 8080;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
createServer(async (q, r) => {
  const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    const f = p.endsWith('/') ? p + 'index.html' : p;
    const data = await readFile(join(root, f));
    r.writeHead(200, { 'content-type': (types[extname(f)] || 'text/plain') + '; charset=utf-8' }).end(data);
  } catch { r.writeHead(404).end('Nicht gefunden'); }
}).listen(port, () => console.log(`http://localhost:${port}`));
