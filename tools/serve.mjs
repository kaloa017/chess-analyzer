// Local preview of the website, the way GitHub Pages serves it: the built chess-analyzer.html as index.html plus
// the PWA files from web/ (manifest, service worker, icons). It does not build: run `npm run build` first.
//   node tools/serve.mjs [port]      (default 4173)  ->  http://localhost:4173/
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.argv[2] || process.env.PORT || 4173);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

function fileFor(urlPath) {
  let p; try { p = normalize(decodeURIComponent(urlPath)).replace(/^[\\/]+/, ''); } catch { return null; }   // malformed %-escapes
  if (!p || p === 'index.html') return join(ROOT, 'chess-analyzer.html');
  if (p.includes('..')) return null;
  const f = join(ROOT, 'web', p);
  return existsSync(f) ? f : null;
}

createServer((req, res) => {
  const f = fileFor(new URL(req.url, 'http://x').pathname);
  if (!f || !existsSync(f)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(f));
}).listen(PORT, '127.0.0.1', () => console.log(`Chess Analyzer preview: http://localhost:${PORT}/`));
