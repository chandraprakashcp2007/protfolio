'use strict';
// Starts the API on a free port with throwaway credentials and signs in.
const http = require('node:http'), { createApp } = require('../lib/app');
const PW = 'throwaway-test-password';
async function boot(env) {
  const s = http.createServer(createApp({ OWNER_PASSWORD: PW, SESSION_SECRET: 'm'.repeat(40), NODE_ENV: 'test', ...env })); await new Promise(r => s.listen(0, '127.0.0.1', r));
  const B = `http://127.0.0.1:${s.address().port}`, h = {};
  const call = async (u, method = 'GET', b, headers = h) => { const r = await fetch(B + u, { method, headers, body: b && JSON.stringify(b) }); return { status: r.status, data: await r.json(), headers: r.headers }; };
  const r = await call('/api/login', 'POST', { password: PW }); h.cookie = r.headers.get('set-cookie').split(';')[0]; h['x-csrf-token'] = r.data.csrf;
  return { base: B, call, stop() { s.close(); s.closeAllConnections(); } };
}
module.exports = { boot, PW };
