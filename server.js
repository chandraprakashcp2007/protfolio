'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { createApp, SEC } = require('./lib/app');
const PORT = Number(process.env.PORT) || 3000;
const PROD = process.env.NODE_ENV === 'production';
const ROOT = path.join(__dirname, 'public');
const handle = createApp(process.env);
delete process.env.OWNER_PASSWORD;
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8' };
const HS = { ...SEC, ...(PROD ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}) };
function serve(req, res, url) {
  let p; try { p = decodeURIComponent(url); } catch { res.writeHead(400, HS); return res.end('Bad request'); }
  if (p.endsWith('/')) p += 'index.html';
  const f = path.normalize(path.join(ROOT, p));
  if (!f.startsWith(ROOT + path.sep)) { res.writeHead(403, HS); return res.end('Forbidden'); }
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404, { ...HS, 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(f).toLowerCase();
    res.writeHead(200, { ...HS, 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600' });
    res.end(d);
  });
}
http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url.startsWith('/api/')) return handle(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, HS); return res.end(); }
  serve(req, res, url);
}).listen(PORT, () => console.log(`Portfolio running on http://localhost:${PORT}`));
