'use strict';
// Minimal in-memory PostgREST stand-in used ONLY by tests. It enforces the same headers the real service needs.
const http = require('http');
const PK = { owner_site_content: 'id', owner_sessions: 'id', owner_login_attempts: 'ip' };
module.exports = function start(port, key) {
  const T = { owner_site_content: new Map(), owner_sessions: new Map(), owner_login_attempts: new Map() };
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'), t = u.pathname.replace('/rest/v1/', '');
    const send = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(o === undefined ? '' : JSON.stringify(o)); };
    if (req.headers.apikey !== key || req.headers.authorization !== 'Bearer ' + key) return send(401, { message: 'bad key' });
    if (req.headers['accept-profile'] !== 'portfolio') return send(406, { message: 'schema not exposed' });
    if (!T[t]) return send(404, { message: 'no table' });
    const pk = PK[t], eq = u.searchParams.get(pk); let d = '';
    req.on('data', c => d += c); req.on('end', () => {
      const key_ = eq && eq.startsWith('eq.') ? eq.slice(3) : null;
      if (req.method === 'GET') return send(200, key_ !== null ? [...T[t].values()].filter(r => String(r[pk]) === key_) : [...T[t].values()].slice(0, 1));
      if (req.method === 'POST') { const r = JSON.parse(d); T[t].set(String(r[pk]), r); return send(201); }
      if (req.method === 'DELETE') { if (key_ !== null) T[t].delete(key_); return send(204); }
      send(405);
    });
  });
  return new Promise(r => srv.listen(port, '127.0.0.1', () => r(srv)));
};
