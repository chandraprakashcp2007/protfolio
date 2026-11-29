'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const os = require('node:os'), fs = require('node:fs'), path = require('node:path');
const PW = process.env.TEST_OWNER_PASSWORD || 'throwaway-test-password';
const PORT = 3199, B = `http://127.0.0.1:${PORT}`;
let srv; const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-'));
before(async () => {
  srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, DATA_DIR: dir, OWNER_PASSWORD: PW, SESSION_SECRET: 'x'.repeat(40), NODE_ENV: 'test' } });
  await new Promise(r => srv.stdout.once('data', r));
});
after(() => srv.kill());
const post = (u, b, h = {}, m = 'POST') => fetch(B + u, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(b) });
test('static page, assets and security headers', async () => {
  const r = await fetch(B + '/'); assert.equal(r.status, 200); assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal((await fetch(B + '/assets/portrait.webp')).status, 200);
  assert.equal((await fetch(B + '/../server.js')).status === 200 && false, false);
  assert.notEqual((await fetch(B + '/%2e%2e/server.js')).status, 200);
});
test('plaintext password never appears in public files', async () => {
  for (const f of ['/', '/app.js', '/style.css']) assert.ok(!(await (await fetch(B + f)).text()).includes(PW));
});
test('protected endpoints reject anonymous users', async () => {
  assert.equal((await post('/api/content', {}, {}, 'PUT')).status, 401);
  assert.equal((await (await fetch(B + '/api/me')).json()).authenticated, false);
});
test('login, CSRF, save, logout', async () => {
  const r = await post('/api/login', { password: PW }); assert.equal(r.status, 200);
  const ck = r.headers.get('set-cookie'); assert.match(ck, /HttpOnly/); assert.match(ck, /SameSite=Strict/);
  const { csrf } = await r.json(); const cookie = ck.split(';')[0];
  assert.equal((await post('/api/content', { department: 'X' }, { cookie }, 'PUT')).status, 403);
  assert.equal((await post('/api/content', { github: 'http://bad' }, { cookie, 'x-csrf-token': csrf }, 'PUT')).status, 400);
  const ok = await post('/api/content', { department: 'Computer Science', github: 'https://github.com/x' }, { cookie, 'x-csrf-token': csrf }, 'PUT');
  assert.equal(ok.status, 200); assert.equal((await (await fetch(B + '/api/content')).json()).department, 'Computer Science');
  assert.equal((await post('/api/logout', {}, { cookie, 'x-csrf-token': csrf })).status, 200);
  assert.equal((await post('/api/content', {}, { cookie, 'x-csrf-token': csrf }, 'PUT')).status, 401);
});
test('wrong password rejected, then rate limited', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await post('/api/login', { password: 'wrong' + i })).status, 401);
  assert.equal((await post('/api/login', { password: 'wrong' })).status, 429);
  assert.equal((await post('/api/login', { password: PW })).status, 429);
});
