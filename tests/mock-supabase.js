'use strict';
// Minimal in-memory PostgREST stand-in used ONLY by tests. It enforces the same headers the real service needs.
const http = require('http');
const PK = { owner_site_content: 'id', owner_sessions: 'id', owner_login_attempts: 'ip', owner_portfolio_items: 'id', owner_media_assets: 'id' };
module.exports = function start(port, key) {
  const T = { owner_site_content: new Map(), owner_sessions: new Map(), owner_login_attempts: new Map() };
  T.owner_portfolio_items = new Map(); T.owner_media_assets = new Map();
  const objects = new Map();
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'), t = u.pathname.replace('/rest/v1/', '');
    const send = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(o === undefined ? '' : JSON.stringify(o)); };
    if (u.pathname.startsWith('/storage/v1/object/')) {
      let path = decodeURIComponent(u.pathname.slice('/storage/v1/object/'.length));
      if (path.startsWith('public/')) path = path.slice('public/'.length);
      if (req.method !== 'GET' && (req.headers.apikey !== key || req.headers.authorization !== 'Bearer ' + key)) return send(401, { message: 'bad key' });
      let data = Buffer.alloc(0); req.on('data', c => { data = Buffer.concat([data, c]); });
      return req.on('end', () => {
        if (req.method === 'POST') { objects.set(path, data); return send(200, { Key: path }); }
        if (req.method === 'GET') { if (!objects.has(path)) return send(404, { message: 'missing' }); res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); return res.end(objects.get(path)); }
        if (req.method === 'DELETE') { objects.delete(path); return send(200, {}); }
        return send(405);
      });
    }
    if (u.pathname === '/storage/v1/bucket/portfolio-public') {
      if (req.headers.apikey !== key || req.headers.authorization !== 'Bearer ' + key) return send(401, { message: 'bad key' });
      return send(200, [{ id: 'portfolio-public', name: 'portfolio-public', public: true }]);
    }
    if (req.headers.apikey !== key || req.headers.authorization !== 'Bearer ' + key) return send(401, { message: 'bad key' });
    if (req.headers['accept-profile'] !== 'portfolio') return send(406, { message: 'schema not exposed' });
    if (!T[t]) return send(404, { message: 'no table' });
    const pk = PK[t], eq = u.searchParams.get(pk); let d = '';
    req.on('data', c => d += c); req.on('end', () => {
      const key_ = eq && eq.startsWith('eq.') ? eq.slice(3) : null;
      if (req.method === 'GET') {
        let rows = [...T[t].values()];
        for (const [field, value] of u.searchParams.entries()) if (value.startsWith('eq.')) rows = rows.filter(r => String(r[field]) === value.slice(3));
        if (u.searchParams.has('order')) { const field = u.searchParams.get('order').split('.')[0]; rows.sort((a, b) => (a[field] || 0) - (b[field] || 0)); }
        if (u.searchParams.has('limit')) rows = rows.slice(0, Number(u.searchParams.get('limit')));
        return send(200, rows);
      }
      if (req.method === 'POST') { const r = JSON.parse(d); T[t].set(String(r[pk]), r); return send(201); }
      if (req.method === 'DELETE') { if (key_ !== null) T[t].delete(key_); return send(204); }
      send(405);
    });
  });
  return new Promise(r => srv.listen(port, '127.0.0.1', () => r(srv)));
};
